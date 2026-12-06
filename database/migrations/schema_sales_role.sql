-- NABIAD Sales Team module, phase 1 (v6.2.47): a new login role 'sales' for Distribution SM / ASM / RSM.
--
-- Today many tables let ANY signed-in role read them (policy "my_role() is not null": cheques, accounts, balances,
-- cash book, collections, parties ...). A 'sales' login must never see those. This file closes that in three layers,
-- and changes nothing for admin, staff or boss:
--   1. Table rows: a RESTRICTIVE policy "sales_guard" on every RLS table in public (and on storage.objects). For any role
--      other than 'sales' it is always true. For 'sales' it is false everywhere, except their own profile, their team in
--      dist_asms, their parties (and those parties' collections, orders, opening and sales register), Distribution items
--      and the brand. Sales logins are read-only in phase 1 (only their own speed samples may be inserted).
--   2. API gate: public.api_request_guard() runs before every Data API request (PostgREST db_pre_request). For 'sales'
--      it allows only the tables and functions listed below and refuses everything else, including SECURITY DEFINER
--      functions, views and any table added later. For other roles it returns at once.
--   3. Admin can create a 'sales' user (admin_create_user) and set the role in Edit user (profiles_role_check).
--
-- Party scope = schema_sales_scope.sql (migration 36): the login's linked sales person and everyone below them.
-- Needs schema_sales_scope.sql. Safe to run twice. Run after a backup: select make_backup('manual');
-- Before running: no 'sales' user exists yet, so nothing changes for anyone until the Admin creates one.
--
-- Rollback (in this order):
--   alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';
--   do $$ declare t record; begin for t in select schemaname, tablename from pg_policies where policyname = 'sales_guard'
--     loop execute format('drop policy sales_guard on %I.%I', t.schemaname, t.tablename); end loop; end $$;
--   update public.profiles set active = false where role = 'sales';   -- before restoring the old role check
begin;

-- 0) refuse to replace a pre-request function that someone else configured
do $$
declare cfg text;
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    select c into cfg from pg_roles r, unnest(r.rolconfig) c
      where r.rolname = 'authenticator' and c like 'pgrst.db_pre_request=%';
    if cfg is not null and cfg <> 'pgrst.db_pre_request=public.api_request_guard' then
      raise exception 'another pre-request function is already configured (%); stop and check', cfg;
    end if;
  end if;
end $$;

-- 1) the role itself
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','staff','boss','sales'));

-- 2) scope helpers for the signed-in sales login (empty for everyone else)
create or replace function public.my_sales_person() returns uuid
language sql stable security definer set search_path = '' as $$
  select pr.sales_person_id from public.profiles pr
  where pr.id = auth.uid() and pr.role = 'sales' and pr.active
$$;

create or replace function public.my_sales_team_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.sales_team_ids(p) from (select public.my_sales_person() p) x where p is not null
$$;

create or replace function public.my_sales_party_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select public.sales_party_ids(auth.uid()) where public.my_sales_person() is not null
$$;

create or replace function public.my_sales_party_names() returns setof text
language sql stable security definer set search_path = '' as $$
  select lower(btrim(p.name)) from public.dist_parties p where p.id in (select public.my_sales_party_ids())
$$;

revoke all on function public.my_sales_person(), public.my_sales_team_ids(), public.my_sales_party_ids(), public.my_sales_party_names() from public, anon;
grant execute on function public.my_sales_person(), public.my_sales_team_ids(), public.my_sales_party_ids(), public.my_sales_party_names() to authenticated;

-- 3) row guard on every RLS table in public. Tables a sales login may read get their scope; all others: nothing.
do $$
declare t record; scope text; ins text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p') and c.relrowsecurity
  loop
    scope := case t.relname
      when 'profiles'        then 'id = (select auth.uid())'
      when 'dist_asms'       then 'id in (select public.my_sales_team_ids())'
      when 'dist_parties'    then 'id in (select public.my_sales_party_ids())'
      when 'dist_collections' then 'party_id in (select public.my_sales_party_ids())'
      when 'dist_opening'    then 'party_id in (select public.my_sales_party_ids())'
      when 'dist_sales_reg'  then 'party_id in (select public.my_sales_party_ids())'
      when 'inv_orders'      then 'ch = ''dist'' and lower(btrim(party)) in (select public.my_sales_party_names())'
      when 'inv_items'       then 'in_dist and active'
      when 'app_brand'       then 'true'
      else 'false' end;
    ins := case t.relname when 'perf_samples' then 'true' else 'false' end;   -- phase 1: read-only
    execute format('drop policy if exists sales_guard on public.%I', t.relname);
    execute format('create policy sales_guard on public.%I as restrictive for all to authenticated '
      'using ((select public.my_role()) is distinct from ''sales'' or (%s)) '
      'with check ((select public.my_role()) is distinct from ''sales'' or (%s))', t.relname, scope, ins);
  end loop;
end $$;

-- cheque photos and any other stored file: nothing for sales
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists sales_guard on storage.objects';
    execute 'create policy sales_guard on storage.objects as restrictive for all to authenticated '
      'using ((select public.my_role()) is distinct from ''sales'') with check ((select public.my_role()) is distinct from ''sales'')';
  end if;
end $$;

-- 4) API gate: a sales login may call only these paths (tables and functions)
create or replace function public.api_request_guard() returns void
language plpgsql stable security definer set search_path = '' as $$
declare p text;
begin
  if auth.uid() is null or public.my_role() is distinct from 'sales' then return; end if;
  p := btrim(coalesce(current_setting('request.path', true), ''), '/');
  if p = any (array[
      'profiles', 'dist_asms', 'dist_parties', 'dist_collections', 'dist_opening', 'dist_sales_reg',
      'inv_items', 'inv_orders', 'app_brand', 'perf_samples',
      'rpc/my_role', 'rpc/set_my_name', 'rpc/verify_my_password', 'rpc/module_access_flag']) then
    return;
  end if;
  raise exception 'sales_not_allowed' using errcode = '42501', detail = p;
end $$;
revoke all on function public.api_request_guard() from public;
grant execute on function public.api_request_guard() to anon, authenticated;

-- 5) the Admin can create a sales login (same as before plus 'sales')
create or replace function public.admin_create_user(p_email text, p_password text, p_name text, p_role text)
returns uuid language plpgsql security definer set search_path = public, extensions, auth as $$
declare uid uuid := gen_random_uuid(); em text := lower(trim(p_email)); nm text := nullif(trim(coalesce(p_name,'')), '');
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  if em !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'bad_email'; end if;
  if length(coalesce(p_password,'')) < 10 then raise exception 'weak_password'; end if;
  if p_role not in ('admin','staff','boss','sales') then raise exception 'bad_role'; end if;
  if exists (select 1 from auth.users where lower(email) = em) then raise exception 'email_exists'; end if;
  insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change_token_new,email_change)
  values ('00000000-0000-0000-0000-000000000000',uid,'authenticated','authenticated',em,crypt(p_password,gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}'::jsonb,jsonb_build_object('name',coalesce(nm,split_part(em,'@',1))),now(),now(),'','','','');
  insert into auth.identities(id,user_id,provider_id,provider,identity_data,last_sign_in_at,created_at,updated_at)
  values (gen_random_uuid(),uid,uid::text,'email',jsonb_build_object('sub',uid::text,'email',em,'email_verified',true,'phone_verified',false),now(),now(),now());
  update public.profiles set name = coalesce(nm,name), role = p_role, active = true where id = uid;
  insert into public.audit_log(user_name,tbl,action,row_key,new) values ((select name from public.profiles where id = auth.uid()),'users','insert',em,jsonb_build_object('role',p_role,'event','user_created'));
  return uid;
end $$;
revoke execute on function public.admin_create_user(text,text,text,text) from anon, public;
grant execute on function public.admin_create_user(text,text,text,text) to authenticated;

-- 6) switch the API gate on
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_pre_request = ''public.api_request_guard''';
  end if;
end $$;

commit;
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
