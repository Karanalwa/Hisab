-- Run after migration_roles_and_plans.sql. Custom roles are scoped to one shop.
begin;
create table if not exists public.hisab_custom_roles (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops on delete cascade,
 name text not null check(char_length(btrim(name)) between 1 and 60),
 permissions text[] not null default '{}' check(permissions <@ array['trade','expenses','register']::text[] and array_position(permissions,null) is null),
 revision integer not null default 0
);
create unique index if not exists hisab_role_name on public.hisab_custom_roles(shop_id,lower(btrim(name)));
alter table public.hisab_custom_roles enable row level security;
revoke all on public.hisab_custom_roles from public,anon,authenticated;
grant select on public.hisab_custom_roles to authenticated;
drop policy if exists read_role_templates on public.hisab_custom_roles;
create policy read_role_templates on public.hisab_custom_roles for select to authenticated using(public.platform_staff() or shop_id=public.auth_shop_id());

create or replace function public.configure_shop_role(target_shop uuid,role_id uuid,title text,abilities text[],expected integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.platform_owner() then raise insufficient_privilege; end if;
 if lower(trim(title)) in ('owner','manager','viewer') then raise exception 'Choose a name distinct from the built-in roles'; end if;
 if role_id is null then
  insert into public.hisab_custom_roles(shop_id,name,permissions) values(target_shop,trim(title),abilities);
 else
  update public.hisab_custom_roles set name=trim(title),permissions=abilities,revision=revision+1 where shop_id=target_shop and id=role_id and revision=expected;
  if not found then raise exception 'Role changed or no longer available. Refresh and try again.';end if;
 end if;
exception when unique_violation then raise exception 'This shop already has a role with that name';
end$$;

create or replace function public.assignable_shop_role(shop uuid,role_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select role_key in ('manager','viewer') or exists(select 1 from public.hisab_custom_roles where shop_id=shop and 'custom:'||id::text=role_key)
$$;
create or replace function public.team_role(target uuid,new_role text) returns void language plpgsql security definer set search_path='' as $$
declare dest uuid;begin
 select shop_id into strict dest from public.profiles where id=target;
 if not public.platform_owner() and (public.workspace_role() is distinct from 'owner' or public.auth_shop_id() is distinct from dest) then raise insufficient_privilege;end if;
 if public.assignable_shop_role(dest,new_role) is not true then raise exception 'Choose a role belonging to this shop';end if;
 update public.profiles set role=new_role where id=target and shop_id=dest and role<>'owner';
 if not found then raise exception 'Owner role is protected';end if;
end$$;
alter table public.hisab_team_invites drop constraint if exists hisab_team_invites_role_check;
create or replace function public.check_invited_shop_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.assignable_shop_role(new.shop_id,new.role) is not true then raise exception 'Choose a role belonging to this shop';end if;
 return new;
end$$;
drop trigger if exists validate_invited_role on public.hisab_team_invites;
create trigger validate_invited_role before insert or update on public.hisab_team_invites for each row execute function public.check_invited_shop_role();

create or replace function public.guard_workspace_write() returns trigger language plpgsql set search_path='' as $$
declare r text; ability text; granted boolean;begin
 if auth.uid() is not null then
 r:=public.workspace_role();
 ability:=case tg_table_name when 'expenses' then 'expenses' when 'cash_register' then 'register' else 'trade' end;
 granted:=r in ('owner','manager') or exists(select 1 from public.hisab_custom_roles where shop_id=public.auth_shop_id() and 'custom:'||id::text=r and ability=any(permissions));
 if granted is not true or (tg_table_name='shops' and r<>'owner' and (tg_op='DELETE' or
 (to_jsonb(new)-'next_invoice_no'-'next_credit_note_no') is distinct from (to_jsonb(old)-'next_invoice_no'-'next_credit_note_no'))) then
 raise exception 'Your shop role does not allow this change' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
revoke all on function public.configure_shop_role(uuid,uuid,text,text[],integer),public.assignable_shop_role(uuid,text) from public,anon,authenticated;
grant execute on function public.configure_shop_role(uuid,uuid,text,text[],integer) to authenticated;
commit;
