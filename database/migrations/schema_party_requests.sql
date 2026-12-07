-- NABIAD: Sales Team phase 3D (v6.251): New Party request -> Admin / Staff approve -> Tally ledger by the Bridge.
--
-- What it gives:
--   1. party_requests: a sales login (or Admin / Staff) asks for a new Distribution party: ledger name, the Tally group
--      it goes under, ASM, district, address, contact person, mobile, note. A sales login may pick only a group it was
--      given (Admin -> Users -> Party groups) or a sub-group of one. The name must not be an app party or a Tally ledger
--      of the company already, and no other open request may carry it.
--   2. The login may change or delete its own request while it is Pending. Admin / Staff edit any field of a Pending
--      request, then party_request_decide() approves it (the app party is created at once, the request is queued for
--      Tally) or rejects it with a reason. A name that Tally already has is linked, never created twice.
--   3. The Bridge (tally_bridge_users) asks list_party_ledger_work(), reserves one row (reserve_party_ledger), creates
--      the ledger in TallyPrime, reads it back, adds the party to its posting map and reports the result
--      (report_party_ledger_result: created / exists / failed). Admin may send a failed or stuck row again.
--   4. Tally writing is OFF until the Admin switches it on (party_ledger_settings.create_enabled, audit-logged); the
--      Bridge has its own switch too (party_ledger_create_enabled in its config).
--   Every change is in the audit log. The API gate allows the request table and its group list for sales.
--
-- Needs schema_sales_entry.sql (53). Safe to run twice.
-- Run after a backup: select make_backup('manual');
-- Verify (read-only):
--   select to_regclass('public.party_requests'), to_regclass('public.party_ledger_settings');
--   select create_enabled from public.party_ledger_settings;                               -- false
--   select proname from pg_proc where proname in ('party_request_decide','list_party_ledger_work','report_party_ledger_result');
-- Rollback:
--   drop table public.party_requests; drop table public.party_ledger_settings;
--   drop function public.party_request_groups(uuid), public.party_request_guard(), public.party_request_decide(uuid,text,text),
--     public.party_request_retry(uuid), public.admin_set_party_ledger_create(boolean), public.list_party_ledger_work(),
--     public.reserve_party_ledger(uuid), public.report_party_ledger_result(uuid,text,text);
--   then run section 6 (api_request_guard) of schema_sales_entry.sql again.
begin;

-- 1) settings: Tally writing off until the Admin switches it on ---------------------------------------------------
create table if not exists public.party_ledger_settings (
  id int primary key default 1 check (id = 1),
  create_enabled boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now());
insert into public.party_ledger_settings (id) values (1) on conflict (id) do nothing;
alter table public.party_ledger_settings enable row level security;
drop policy if exists plset_read on public.party_ledger_settings;
drop policy if exists sales_guard on public.party_ledger_settings;
create policy plset_read on public.party_ledger_settings for select to authenticated
  using ((select public.my_role()) in ('admin', 'staff', 'boss') or (select public.is_tally_bridge()));
create policy sales_guard on public.party_ledger_settings as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales') with check ((select public.my_role()) is distinct from 'sales');
revoke all on public.party_ledger_settings from anon, authenticated;
grant select on public.party_ledger_settings to authenticated;

create or replace function public.admin_set_party_ledger_create(p_on boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare nm text;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'not_allowed' using errcode = '42501'; end if;
  select name into nm from public.profiles where id = auth.uid();
  update public.party_ledger_settings set create_enabled = coalesce(p_on, false), updated_by = nm, updated_at = now() where id = 1;
  insert into public.audit_log(user_name, tbl, action, row_key, old, new)
    values (coalesce(nm, 'admin'), 'party_ledger_settings', 'update', 'Tally ledger creation', null, jsonb_build_object('create_enabled', coalesce(p_on, false)));
  return coalesce(p_on, false);
end $$;
revoke all on function public.admin_set_party_ledger_create(boolean) from public, anon;
grant execute on function public.admin_set_party_ledger_create(boolean) to authenticated;

-- 2) requests ------------------------------------------------------------------------------------------------------
create table if not exists public.party_requests (
  id uuid primary key default gen_random_uuid(),
  company text not null default 'Nabiad Distribution Ltd.' check (company = 'Nabiad Distribution Ltd.'),
  name text not null check (length(btrim(name)) between 3 and 99),
  grp text not null check (length(btrim(grp)) between 1 and 120),
  asm text check (asm is null or length(asm) <= 120),
  district text check (district is null or length(district) <= 60),
  address text check (address is null or length(address) <= 300),
  contact_person text check (contact_person is null or length(contact_person) <= 100),
  phone text check (phone is null or length(phone) <= 40),
  note text check (note is null or length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  user_id uuid default auth.uid(),
  requested_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 300),
  party_id uuid references public.dist_parties(id) on delete set null,
  tally_status text check (tally_status in ('queued', 'sending', 'created', 'exists', 'failed')),
  tally_error text,
  tally_at timestamptz,
  tally_attempts int not null default 0);
create unique index if not exists party_requests_open_name_uq on public.party_requests (lower(btrim(name))) where status <> 'rejected';
create index if not exists party_requests_status_ix on public.party_requests (status, created_at desc);
create index if not exists party_requests_tally_ix on public.party_requests (tally_status) where tally_status in ('queued', 'sending');

-- groups a login may file a party under: its Party groups and their sub-groups (sales); every Distribution group (Admin / Staff)
create or replace function public.party_request_groups(p_user uuid default null) returns table(grp text, parent text, depth int)
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := coalesce(p_user, auth.uid()); r text := public.my_role();
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if r in ('admin', 'staff') and p_user is null then
    return query select t.name, t.parent, 0 from public.tally_groups t where t.company = 'Nabiad Distribution Ltd.' order by t.name;
    return;
  end if;
  if u is distinct from auth.uid() and r is distinct from 'admin' then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
    with recursive g(name, parent, depth) as (
      select a.grp, null::text, 0 from public.sales_group_access a where a.user_id = u and a.company = 'Nabiad Distribution Ltd.'
      union all
      select t.name, t.parent, g.depth + 1 from public.tally_groups t
        join g on t.company = 'Nabiad Distribution Ltd.' and lower(btrim(t.parent)) = lower(btrim(g.name)) where g.depth < 20)
    select distinct on (lower(btrim(g.name))) g.name, g.parent, g.depth from g order by lower(btrim(g.name)), g.depth;
end $$;
revoke all on function public.party_request_groups(uuid) from public, anon;
grant execute on function public.party_request_groups(uuid) to authenticated;

-- the database fixes what a login cannot choose; status and Tally fields change only through the functions below
create or replace function public.party_request_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r text := public.my_role(); via text := coalesce(current_setting('nabiad.party_request', true), '');
begin
  if via = 'rpc' then new.updated_at := now(); return new; end if;
  if tg_op = 'DELETE' then
    if r in ('admin', 'staff') and old.status <> 'approved' then return old; end if;
    if r = 'sales' and old.user_id = auth.uid() and old.status = 'pending' then return old; end if;
    raise exception 'party_request_locked' using errcode = '42501';
  end if;
  if r is null or r not in ('admin', 'staff', 'sales') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if tg_op = 'UPDATE' then
    if old.status <> 'pending' or (r = 'sales' and old.user_id is distinct from auth.uid()) then
      raise exception 'party_request_locked' using errcode = '42501';
    end if;
    new.id := old.id; new.user_id := old.user_id; new.requested_by := old.requested_by; new.created_at := old.created_at;
  else
    new.user_id := auth.uid(); new.created_at := now();
    new.requested_by := coalesce((select pr.name from public.profiles pr where pr.id = auth.uid()), 'User') || case when r = 'sales' then ' (Sales)' else '' end;
  end if;
  new.company := 'Nabiad Distribution Ltd.'; new.status := 'pending';
  new.decided_by := null; new.decided_at := null; new.decision_note := null; new.party_id := null;
  new.tally_status := null; new.tally_error := null; new.tally_at := null; new.tally_attempts := 0;
  new.name := regexp_replace(btrim(coalesce(new.name, '')), '\s+', ' ', 'g');
  new.grp := btrim(coalesce(new.grp, ''));
  if new.name ~ '[<>&"\\]|[[:cntrl:]]' then raise exception 'party_name_bad' using errcode = '22023'; end if;
  new.asm := nullif(btrim(coalesce(new.asm, '')), ''); new.district := nullif(btrim(coalesce(new.district, '')), '');
  new.address := nullif(btrim(coalesce(new.address, '')), ''); new.contact_person := nullif(btrim(coalesce(new.contact_person, '')), '');
  new.phone := nullif(regexp_replace(coalesce(new.phone, ''), '[^0-9+ ,-]', '', 'g'), ''); new.note := nullif(btrim(coalesce(new.note, '')), '');
  if not exists (select 1 from public.party_request_groups(case when r = 'sales' then auth.uid() else null end) g where lower(btrim(g.grp)) = lower(new.grp)) then
    raise exception 'party_group_not_allowed' using errcode = '42501';
  end if;
  new.asm := coalesce(new.asm, new.grp);
  if exists (select 1 from public.dist_parties p where lower(btrim(p.name)) = lower(new.name))
     or exists (select 1 from public.tally_ledgers l where l.company = new.company and lower(btrim(l.name)) = lower(new.name)) then
    raise exception 'party_exists' using errcode = '23505';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.party_request_guard() from public, anon, authenticated;
drop trigger if exists a_party_request_guard on public.party_requests;
create trigger a_party_request_guard before insert or update or delete on public.party_requests
  for each row execute function public.party_request_guard();
drop trigger if exists audit_party_requests on public.party_requests;
create trigger audit_party_requests after insert or update or delete on public.party_requests
  for each row execute function public.audit_trg();

alter table public.party_requests enable row level security;
drop policy if exists preq_read on public.party_requests;
drop policy if exists preq_ins on public.party_requests;
drop policy if exists preq_upd on public.party_requests;
drop policy if exists preq_del on public.party_requests;
drop policy if exists sales_guard on public.party_requests;
create policy preq_read on public.party_requests for select to authenticated
  using ((select public.my_role()) in ('admin', 'staff', 'boss') or user_id = (select auth.uid()));
create policy preq_ins on public.party_requests for insert to authenticated
  with check ((select public.my_role()) in ('admin', 'staff', 'sales'));
create policy preq_upd on public.party_requests for update to authenticated
  using ((select public.my_role()) in ('admin', 'staff') or (user_id = (select auth.uid()) and status = 'pending'))
  with check ((select public.my_role()) in ('admin', 'staff') or user_id = (select auth.uid()));
create policy preq_del on public.party_requests for delete to authenticated
  using ((select public.my_role()) in ('admin', 'staff') or (user_id = (select auth.uid()) and status = 'pending'));
create policy sales_guard on public.party_requests as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales' or user_id = (select auth.uid()))
  with check ((select public.my_role()) is distinct from 'sales' or user_id = (select auth.uid()));
revoke all on public.party_requests from anon, authenticated;
grant select, insert, update, delete on public.party_requests to authenticated;

-- 3) Admin / Staff decide --------------------------------------------------------------------------------------------
create or replace function public.party_request_decide(p_id uuid, p_action text, p_note text default null) returns public.party_requests
language plpgsql security definer set search_path = '' as $$
declare q public.party_requests; nm text; pid uuid; in_tally boolean;
begin
  if public.my_role() not in ('admin', 'staff') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_action not in ('approve', 'reject') then raise exception 'bad_action' using errcode = '22023'; end if;
  select * into q from public.party_requests where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if q.status <> 'pending' then raise exception 'party_request_locked' using errcode = '42501'; end if;
  select name into nm from public.profiles where id = auth.uid();
  perform set_config('nabiad.party_request', 'rpc', true);
  if p_action = 'reject' then
    if length(btrim(coalesce(p_note, ''))) < 3 then raise exception 'reason_required' using errcode = '22023'; end if;
    update public.party_requests set status = 'rejected', decided_by = nm, decided_at = now(), decision_note = left(btrim(p_note), 300)
      where id = p_id returning * into q;
  else
    if exists (select 1 from public.dist_parties p where lower(btrim(p.name)) = lower(btrim(q.name))) then
      raise exception 'party_exists' using errcode = '23505';
    end if;
    in_tally := exists (select 1 from public.tally_ledgers l where l.company = q.company and lower(btrim(l.name)) = lower(btrim(q.name)));
    insert into public.dist_parties (id, name, asm, district, address, contact_person, phone, note, active, entered_by)
      values (gen_random_uuid(), q.name, q.asm, q.district, q.address, q.contact_person, q.phone, q.note, true, coalesce(nm, 'Admin'))
      returning id into pid;
    update public.party_requests set status = 'approved', decided_by = nm, decided_at = now(),
        decision_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), party_id = pid,
        tally_status = case when in_tally then 'exists' else 'queued' end, tally_at = case when in_tally then now() end
      where id = p_id returning * into q;
  end if;
  perform set_config('nabiad.party_request', '', true);
  return q;
end $$;
revoke all on function public.party_request_decide(uuid, text, text) from public, anon;
grant execute on function public.party_request_decide(uuid, text, text) to authenticated;

-- Admin: send a failed (or stuck) request to the Bridge again; the Bridge checks Tally first, so nothing is made twice
create or replace function public.party_request_retry(p_id uuid) returns public.party_requests
language plpgsql security definer set search_path = '' as $$
declare q public.party_requests;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform set_config('nabiad.party_request', 'rpc', true);
  update public.party_requests set tally_status = 'queued', tally_error = null
    where id = p_id and status = 'approved' and tally_status in ('failed', 'sending') returning * into q;
  perform set_config('nabiad.party_request', '', true);
  if q.id is null then raise exception 'party_request_locked' using errcode = '42501'; end if;
  return q;
end $$;
revoke all on function public.party_request_retry(uuid) from public, anon;
grant execute on function public.party_request_retry(uuid) to authenticated;

-- 4) Bridge work queue -----------------------------------------------------------------------------------------------
create or replace function public.list_party_ledger_work()
returns table(id uuid, company text, name text, grp text, address text, contact_person text, phone text, party_id uuid)
language sql stable security definer set search_path = '' as $$
  select q.id, q.company, q.name, q.grp, q.address, q.contact_person, q.phone, q.party_id
  from public.party_requests q, public.party_ledger_settings s
  where public.is_tally_bridge() and s.id = 1 and s.create_enabled
    and q.status = 'approved' and q.tally_status = 'queued'
  order by q.decided_at, q.id
  limit 20;
$$;
revoke all on function public.list_party_ledger_work() from public, anon, authenticated;
grant execute on function public.list_party_ledger_work() to authenticated;

create or replace function public.reserve_party_ledger(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  if not public.is_tally_bridge() or not exists (select 1 from public.party_ledger_settings where id = 1 and create_enabled) then
    return false;
  end if;
  perform set_config('nabiad.party_request', 'rpc', true);
  update public.party_requests set tally_status = 'sending', tally_attempts = tally_attempts + 1, tally_at = now()
    where id = p_id and status = 'approved' and tally_status = 'queued';
  ok := found;
  perform set_config('nabiad.party_request', '', true);
  return ok;
end $$;
revoke all on function public.reserve_party_ledger(uuid) from public, anon, authenticated;
grant execute on function public.reserve_party_ledger(uuid) to authenticated;

create or replace function public.report_party_ledger_result(p_id uuid, p_status text, p_error text default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  if not public.is_tally_bridge() then return false; end if;
  if p_status not in ('created', 'exists', 'failed') then raise exception 'bad_status' using errcode = '22023'; end if;
  perform set_config('nabiad.party_request', 'rpc', true);
  update public.party_requests set tally_status = p_status, tally_at = now(),
      tally_error = case when p_status = 'failed' then left(coalesce(nullif(btrim(p_error), ''), 'Tally did not create the ledger'), 300) end
    where id = p_id and status = 'approved' and tally_status = 'sending';
  ok := found;
  perform set_config('nabiad.party_request', '', true);
  return ok;
end $$;
revoke all on function public.report_party_ledger_result(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_party_ledger_result(uuid, text, text) to authenticated;

-- 5) API gate: migration 53's rules plus the request table and its group list for sales ------------------------------
create or replace function public.api_request_guard() returns void
language plpgsql stable security definer set search_path = '' as $$
declare p text; pol public.app_login_policy;
begin
  if auth.uid() is null or public.my_role() is distinct from 'sales' then return; end if;
  p := btrim(coalesce(current_setting('request.path', true), ''), '/');
  if p = any (array['profiles', 'app_brand', 'perf_samples', 'rpc/my_role', 'rpc/my_login_status', 'rpc/mark_email_verified',
                    'rpc/module_access_flag', 'rpc/verify_my_password']) then
    return;
  end if;
  select * into pol from public.app_login_policy where id = 1;
  if found then
    if pol.sales_2fa and coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2' then
      raise exception 'sales_verify_needed' using errcode = '42501', detail = '2fa';
    end if;
    if pol.sales_email and not exists (select 1 from public.login_verifications v join auth.users u on u.id = v.user_id
                                        where v.user_id = auth.uid() and v.email_verified_at is not null and lower(v.email) = lower(u.email)) then
      raise exception 'sales_verify_needed' using errcode = '42501', detail = 'email';
    end if;
    if pol.sales_phone and not exists (select 1 from auth.users u where u.id = auth.uid() and u.phone_confirmed_at is not null) then
      raise exception 'sales_verify_needed' using errcode = '42501', detail = 'phone';
    end if;
  end if;
  if p = any (array[
      'dist_asms', 'dist_parties', 'dist_collections', 'dist_opening', 'dist_sales_reg', 'dist_collection_slips', 'party_requests',
      'inv_items', 'inv_orders', 'sales_group_access', 'app_login_policy', 'login_verifications',
      'rpc/sales_party_scope', 'rpc/sales_ledger_balances', 'rpc/sales_ledger_book', 'rpc/sales_deposit_accounts',
      'rpc/party_request_groups', 'rpc/set_my_name']) then
    return;
  end if;
  raise exception 'sales_not_allowed' using errcode = '42501', detail = p;
end $$;
revoke all on function public.api_request_guard() from public;
grant execute on function public.api_request_guard() to anon, authenticated;

commit;
notify pgrst, 'reload schema';
