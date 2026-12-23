-- Run in the Supabase SQL Editor. Enrol the owner's verified Auth user ID separately:
-- insert into public.hisab_admins (user_id) values ('YOUR-AUTH-USER-UUID');
begin;

create table if not exists public.hisab_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.hisab_admins enable row level security;
revoke all on public.hisab_admins from public, anon, authenticated;
grant select on public.hisab_admins to authenticated;
drop policy if exists read_own_admin_role on public.hisab_admins;
create policy read_own_admin_role on public.hisab_admins for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.hisab_workspace_notice (
  id integer primary key check (id = 1),
  message text not null default '' check (char_length(message) <= 280),
  revision integer not null default 0
);
insert into public.hisab_workspace_notice(id) values (1) on conflict do nothing;
alter table public.hisab_workspace_notice enable row level security;
revoke all on public.hisab_workspace_notice from public, anon, authenticated;
grant select on public.hisab_workspace_notice to authenticated;
drop policy if exists read_workspace_notice on public.hisab_workspace_notice;
create policy read_workspace_notice on public.hisab_workspace_notice for select to authenticated using (true);

create or replace function public.hisab_admin_summary()
returns table(shops bigint, invoices bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.shops), (select count(*) from public.invoices)
  where exists (select 1 from public.hisab_admins where user_id = auth.uid());
$$;

create or replace function public.hisab_set_notice(body text, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.hisab_admins where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  update public.hisab_workspace_notice set message = btrim(body), revision = revision + 1
    where id = 1 and revision = expected_revision;
  return found;
end;
$$;
revoke all on function public.hisab_admin_summary(), public.hisab_set_notice(text,integer) from public, anon;
grant execute on function public.hisab_admin_summary(), public.hisab_set_notice(text,integer) to authenticated;
create table if not exists public.hisab_blocked_shops (
  id uuid primary key references public.shops(id) on delete cascade
);
create table if not exists public.hisab_blocked_users (
  id uuid primary key references auth.users(id) on delete cascade
);
alter table public.hisab_blocked_shops enable row level security;
alter table public.hisab_blocked_users enable row level security;
revoke all on public.hisab_blocked_users, public.hisab_blocked_shops from public, anon, authenticated;

create or replace function public.auth_shop_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.shop_id from public.profiles p where p.id = auth.uid()
    and not exists(select 1 from public.hisab_blocked_users b where b.id=p.id)
    and not exists(select 1 from public.hisab_blocked_shops b where b.id=p.shop_id);
$$;

create or replace function public.hisab_directory(kind text, term text, page_start integer)
returns table(id uuid, label text, detail text, blocked boolean, protected boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.hisab_admins where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if kind='shop' then
    return query select s.id,s.name,s.state,b.id is not null,
      exists(select 1 from public.profiles p join public.hisab_admins a on a.user_id=p.id where p.shop_id=s.id)
      from public.shops s left join public.hisab_blocked_shops b on b.id=s.id
      where strpos(lower(s.name),lower(coalesce(term,'')))>0 order by s.name,s.id limit 26 offset greatest(page_start,0);
  elsif kind='user' then
    return query select u.id,coalesce(u.email::text,u.id::text),coalesce(s.name,'No shop'),b.id is not null,a.user_id is not null
      from auth.users u left join public.profiles p on p.id=u.id left join public.shops s on s.id=p.shop_id
      left join public.hisab_blocked_users b on b.id=u.id left join public.hisab_admins a on a.user_id=u.id
      where strpos(lower(coalesce(u.email::text,'')),lower(coalesce(term,'')))>0
      order by u.email,u.id limit 26 offset greatest(page_start,0);
  else raise exception 'Invalid directory'; end if;
end;
$$;

create or replace function public.hisab_set_block(kind text,target_id uuid,blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.hisab_admins where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if blocked is null then raise exception 'Missing status'; end if;
  if kind='shop' then
    if blocked then
      if exists(select 1 from public.profiles p join public.hisab_admins a on a.user_id=p.id where p.shop_id=target_id)
        then raise exception 'Admin shop is protected'; end if;
      insert into public.hisab_blocked_shops values(target_id) on conflict do nothing;
    else delete from public.hisab_blocked_shops where id=target_id; end if;
  elsif kind='user' then
    if blocked then
      if exists(select 1 from public.hisab_admins where user_id=target_id) then raise exception 'Admin is protected'; end if;
      insert into public.hisab_blocked_users values(target_id) on conflict do nothing;
    else delete from public.hisab_blocked_users where id=target_id; end if;
  else raise exception 'Invalid directory'; end if;
end;
$$;
revoke all on function public.hisab_directory(text,text,integer), public.hisab_set_block(text,uuid,boolean) from public,anon;
grant execute on function public.hisab_directory(text,text,integer), public.hisab_set_block(text,uuid,boolean) to authenticated;
commit;
