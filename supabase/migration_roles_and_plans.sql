-- Apply after migration_platform_admin.sql. Existing shops retain unrestricted access.
begin;
alter table public.hisab_admins add column if not exists platform_role text not null default 'owner'
  check(platform_role in ('owner','support'));
create or replace function public.platform_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.hisab_admins where user_id=auth.uid() and platform_role='owner')
$$;
create or replace function public.platform_staff() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.hisab_admins where user_id=auth.uid())
$$;
create table if not exists public.hisab_access_events (
 id bigint generated always as identity primary key, actor uuid not null, actor_email text, target uuid not null,
 kind text not null, action text not null, reason text not null, occurred_at timestamptz not null default now()
);
create index if not exists hisab_events_target on public.hisab_access_events(target,kind,id desc);
create table if not exists public.hisab_plans (
 shop_id uuid primary key references public.shops on delete cascade, plan text not null check(plan in ('trial','standard','pro')),
 valid_until date, grace_days int not null check(grace_days between 0 and 90)
);
create table if not exists public.hisab_campaigns (
 id bigint generated always as identity primary key, message text not null check(char_length(trim(message)) between 1 and 280),
 shop_id uuid references public.shops on delete cascade, plan text check(plan in ('trial','standard','pro')),
 starts_at timestamptz not null, ends_at timestamptz not null, check(ends_at>starts_at),check(shop_id is null or plan is null)
);
create table if not exists public.hisab_team_invites (
 email text primary key, shop_id uuid not null references public.shops on delete cascade,
 role text not null check(role in ('manager','viewer')), expires_at timestamptz not null
);
do $$declare t text; begin foreach t in array array['hisab_access_events','hisab_plans','hisab_campaigns','hisab_team_invites'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
end loop;end$$;

create or replace function public.workspace_denial() returns text language sql stable security definer set search_path='' as $$
 select case when bu.id is not null then coalesce((select reason from public.hisab_access_events where kind='user' and target=p.id and action='block' order by id desc limit 1),'User access paused.')
 when bs.id is not null then coalesce((select reason from public.hisab_access_events where kind='shop' and target=p.shop_id and action='block' order by id desc limit 1),'Shop access paused.')
 when sub.valid_until+sub.grace_days < (now() at time zone 'Asia/Kolkata')::date then 'The shop plan and grace period have expired.'
 end from public.profiles p left join public.hisab_blocked_users bu on bu.id=p.id
 left join public.hisab_blocked_shops bs on bs.id=p.shop_id left join public.hisab_plans sub on sub.shop_id=p.shop_id where p.id=auth.uid()
$$;
create or replace function public.auth_shop_id() returns uuid language sql stable security definer set search_path='' as $$
 select shop_id from public.profiles where id=auth.uid() and public.workspace_denial() is null
$$;
create or replace function public.workspace_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.profiles where id=auth.uid() and shop_id=public.auth_shop_id()
$$;
-- Protect operational tables even when an invoice or stock RPC runs as its definer.
create or replace function public.guard_workspace_write() returns trigger language plpgsql set search_path='' as $$
declare r text; begin
 if auth.uid() is not null then
 r:=public.workspace_role();
 if coalesce(r,'') not in ('owner','manager') or (tg_table_name='shops' and tg_op='UPDATE' and r='manager' and
 (to_jsonb(new)-'next_invoice_no'-'next_credit_note_no') is distinct from (to_jsonb(old)-'next_invoice_no'-'next_credit_note_no')) or
 (tg_table_name='shops' and tg_op='DELETE' and r<>'owner') then raise exception 'Your shop role does not allow this change' using errcode='42501'; end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
do $$declare t text;begin foreach t in array array['products','customers','invoices','purchases','credit_notes','cash_register','stock_adjustments','expenses','shops'] loop
 execute format('drop trigger if exists hisab_role_guard on public.%I',t);
 execute format('create trigger hisab_role_guard before %s on public.%I for each row execute function public.guard_workspace_write()',case when t='shops' then 'update or delete' else 'insert or update or delete' end,t);
end loop;end$$;
-- Shop metadata, numbering and assets are owner-controlled; RPCs increment counters as definer.
drop policy if exists hisab_shop_update_owner on public.shops;
create policy hisab_shop_update_owner on public.shops as restrictive for update to authenticated using(public.workspace_role()='owner') with check(public.workspace_role()='owner');
do $$begin if to_regclass('storage.objects') is not null then
 execute 'drop policy if exists hisab_asset_insert_owner on storage.objects';
 execute 'create policy hisab_asset_insert_owner on storage.objects as restrictive for insert to authenticated with check(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'')';
 execute 'drop policy if exists hisab_asset_update_owner on storage.objects';
 execute 'create policy hisab_asset_update_owner on storage.objects as restrictive for update to authenticated using(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'') with check(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'')';
 execute 'drop policy if exists hisab_asset_delete_owner on storage.objects';
 execute 'create policy hisab_asset_delete_owner on storage.objects as restrictive for delete to authenticated using(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'')';
end if;end$$;

create or replace function public.manage_access(kind text,target_id uuid,blocked boolean,reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.platform_owner() then raise insufficient_privilege;end if;
 if reason is null or char_length(trim(reason)) not between 1 and 300 then raise exception 'Enter a reason (1–300 characters)';end if;
 perform public.hisab_set_block(kind,target_id,blocked);
 insert into public.hisab_access_events(actor,actor_email,target,kind,action,reason)
 select auth.uid(),u.email,target_id,kind,case when blocked then 'block' else 'activate' end,trim(reason) from auth.users u where u.id=auth.uid();
end$$;
revoke execute on function public.hisab_set_block(text,uuid,boolean) from authenticated;
create or replace function public.guard_admin_notice() returns trigger language plpgsql set search_path='' as $$
begin if auth.uid() is not null and not public.platform_owner() then raise insufficient_privilege;end if;return new;end$$;
drop trigger if exists owner_notice on public.hisab_workspace_notice;
create trigger owner_notice before update on public.hisab_workspace_notice for each row execute function public.guard_admin_notice();

create or replace function public.assign_platform_support(account_email text,enabled boolean) returns void language plpgsql security definer set search_path='' as $$
declare target uuid;begin
 if not public.platform_owner() then raise insufficient_privilege;end if;
 select id into strict target from auth.users where lower(email)=lower(trim(account_email)) and email_confirmed_at is not null;
 if exists(select 1 from public.hisab_admins where user_id=target and platform_role='owner') then raise exception 'Owner is protected';end if;
 if enabled then insert into public.hisab_admins values(target,'support') on conflict do nothing;
 else delete from public.hisab_admins where user_id=target and platform_role='support';end if;
end$$;
create or replace function public.set_shop_plan(target uuid,tier text,through_date date,grace integer) returns void language plpgsql security definer set search_path='' as $$
begin if not public.platform_owner() then raise insufficient_privilege;end if;
 if tier='trial' and through_date is null then raise exception 'A trial needs an end date';end if;
 insert into public.hisab_plans values(target,tier,through_date,grace) on conflict(shop_id) do update set plan=excluded.plan,valid_until=excluded.valid_until,grace_days=excluded.grace_days;
end$$;
create or replace function public.schedule_notice(body text,target uuid,tier text,start_time timestamptz,end_time timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin if not public.platform_owner() then raise insufficient_privilege;end if;
 insert into public.hisab_campaigns(message,shop_id,plan,starts_at,ends_at) values(trim(body),target,tier,start_time,end_time);
end$$;
create or replace function public.cancel_notice(target bigint) returns void language plpgsql security definer set search_path='' as $$
begin if not public.platform_owner() then raise insufficient_privilege;end if;delete from public.hisab_campaigns where id=target;end$$;
create or replace function public.my_notices() returns setof text language sql stable security definer set search_path='' as $$
 select c.message from public.hisab_campaigns c where public.auth_shop_id() is not null and now()>=c.starts_at and now()<c.ends_at
 and (c.shop_id is null or c.shop_id=public.auth_shop_id()) and (c.plan is null or exists(select 1 from public.hisab_plans p where p.shop_id=public.auth_shop_id() and p.plan=c.plan)) order by c.id desc
$$;
create or replace function public.shop_team(target uuid) returns table(member_id uuid,email text,role text,last_sign_in timestamptz)
language sql stable security definer set search_path='' as $$
 select p.id,u.email::text,p.role,u.last_sign_in_at from public.profiles p join auth.users u on u.id=p.id where p.shop_id=target
 and (public.platform_staff() or (target=public.auth_shop_id() and public.workspace_role()='owner')) order by u.email
$$;
create or replace function public.team_role(target uuid,new_role text) returns void language plpgsql security definer set search_path='' as $$
begin if public.workspace_role() is distinct from 'owner' or new_role not in ('manager','viewer') or new_role is null then raise insufficient_privilege;end if;
 update public.profiles set role=new_role where id=target and shop_id=public.auth_shop_id() and role<>'owner';
 if not found then raise exception 'Member unavailable or protected';end if;
end$$;
create or replace function public.invite_shop_member(account_email text,new_role text) returns void language plpgsql security definer set search_path='' as $$
begin if public.workspace_role() is distinct from 'owner' then raise insufficient_privilege;end if;
 if account_email is null or trim(account_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter an email address';end if;
 if exists(select 1 from auth.users where lower(email)=lower(trim(account_email))) then raise exception 'Use an email that has not registered a Hisab account';end if;
 insert into public.hisab_team_invites values(lower(trim(account_email)),public.auth_shop_id(),new_role,now()+interval '7 days')
 on conflict(email) do update set role=excluded.role,shop_id=excluded.shop_id,expires_at=excluded.expires_at
 where hisab_team_invites.shop_id=excluded.shop_id or hisab_team_invites.expires_at<now();
 if not found then raise exception 'An invitation is already pending';end if;
end$$;
-- Do not expose an invited shop until the recipient proves ownership of their email.
create or replace function public.accept_shop_invite() returns boolean language plpgsql security definer set search_path='' as $$
declare i public.hisab_team_invites;u auth.users; p public.profiles;begin
 select * into u from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if not found then return false;end if;
 select * into i from public.hisab_team_invites where email=lower(u.email) and expires_at>now() for update;
 if not found or u.created_at < i.expires_at-interval '7 days' then return false;end if;
 select * into strict p from public.profiles where id=u.id for update;
 if p.role<>'owner' or exists(select 1 from public.customers where shop_id=p.shop_id) or exists(select 1 from public.expenses where shop_id=p.shop_id) or exists(select 1 from public.cash_register where shop_id=p.shop_id) or exists(select 1 from public.purchases where shop_id=p.shop_id) or exists(select 1 from public.invoices where shop_id=p.shop_id) or exists(select 1 from public.products where shop_id=p.shop_id) or exists(select 1 from public.profiles where shop_id=p.shop_id and id<>p.id) then raise exception 'Existing workspace needs manual review';end if;
 if public.auth_shop_id() is null then raise insufficient_privilege;end if;
 update public.profiles set shop_id=i.shop_id,role=i.role where id=u.id;
 delete from public.hisab_team_invites where email=i.email;return true;
end$$;
grant select on public.hisab_access_events,public.hisab_plans,public.hisab_campaigns,public.hisab_team_invites to authenticated;
drop policy if exists staff_read_events on public.hisab_access_events;
create policy staff_read_events on public.hisab_access_events for select to authenticated using(public.platform_staff());
drop policy if exists staff_read_plans on public.hisab_plans;
create policy staff_read_plans on public.hisab_plans for select to authenticated using(public.platform_staff());
drop policy if exists staff_read_campaigns on public.hisab_campaigns;
create policy staff_read_campaigns on public.hisab_campaigns for select to authenticated using(public.platform_staff());
drop policy if exists owner_read_invites on public.hisab_team_invites;
create policy owner_read_invites on public.hisab_team_invites for select to authenticated using(shop_id=public.auth_shop_id() and public.workspace_role()='owner');
create or replace function public.cancel_shop_invite(account_email text) returns void language plpgsql security definer set search_path='' as $$
begin if public.workspace_role() is distinct from 'owner' then raise insufficient_privilege;end if;
 delete from public.hisab_team_invites where shop_id=public.auth_shop_id() and email=account_email;end$$;
create or replace function public.platform_staff_directory() returns table(email text,role text)
language sql stable security definer set search_path='' as $$
 select u.email::text,a.platform_role from public.hisab_admins a join auth.users u on u.id=a.user_id
 where public.platform_owner() order by u.email
$$;
create or replace function public.shop_overview(target uuid) returns table(name text,created_at timestamptz,blocked boolean,last_invoice timestamptz)
language sql stable security definer set search_path='' as $$
 select s.name,s.created_at,b.id is not null,(select max(i.created_at) from public.invoices i where i.shop_id=s.id)
 from public.shops s left join public.hisab_blocked_shops b on b.id=s.id where s.id=target and public.platform_staff()
$$;
do $$declare fn regprocedure;begin for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('platform_owner','platform_staff','workspace_denial','workspace_role','manage_access','assign_platform_support','set_shop_plan','schedule_notice','cancel_notice','my_notices','shop_team','team_role','invite_shop_member','accept_shop_invite','cancel_shop_invite','shop_overview','platform_staff_directory')
 loop execute format('revoke all on function %s from public,anon',fn);execute format('grant execute on function %s to authenticated',fn);end loop;end$$;
grant execute on function public.workspace_denial() to anon;
commit;
