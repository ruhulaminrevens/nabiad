-- NABIAD: registration (v6.307). A new person asks for a login on the Log in screen; it works only after the Admin approves.
--
-- What it gives:
--   1. account_requests: name, office email, mobile number, status (pending / approved / rejected / known), who decided and when.
--      No password is asked for or stored: the Admin sets one at approval and hands it over personally.
--   2. request_account(): the only thing a signed-out visitor can call. It adds one pending row and returns nothing
--      else. It never says whether an email already has a login or an open request, so it can't be used to find out who
--      works here. A known email is kept as a 'known' row, not shown to the Admin, so it uses up the
--      limits like a new one and the limits give nothing away. For all visitors together: 10 an hour, 30 a day.
--   3. account_request_decide(): Admin only. Approve creates the login through admin_create_user() with the role and the
--      password the Admin chose; reject only marks the row. Both are written to the audit log.
--   Supabase's own public sign-up is not used and stays switched off.
--
-- Needs schema_sales_role.sql (admin_create_user with the sales role). Changes no existing row. Safe to run twice.
-- Run after a backup: select make_backup('manual');
-- Verify (read-only):
--   select to_regclass('public.account_requests');
--   select has_table_privilege('anon', 'public.account_requests', 'select');                                  -- false
--   select has_function_privilege('anon', 'public.request_account(text,text,text)', 'execute');               -- true
--   select has_function_privilege('anon', 'public.account_request_decide(uuid,boolean,text,text,text)', 'execute');  -- false
-- Rollback (logins that were already approved stay):
--   drop function public.request_account(text,text,text), public.account_request_decide(uuid,boolean,text,text,text);
--   drop table public.account_requests;
begin;

create table if not exists public.account_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 80),
  email text not null check (length(email) <= 160 and email = lower(email)),
  phone text not null check (phone ~ '^\+?[0-9]{8,15}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'known')),
  created_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz,
  user_id uuid);
create unique index if not exists account_requests_one_open on public.account_requests (email) where status = 'pending';
create index if not exists account_requests_recent on public.account_requests (created_at desc);

alter table public.account_requests enable row level security;
drop policy if exists areq_read on public.account_requests;
drop policy if exists sales_guard on public.account_requests;
create policy areq_read on public.account_requests for select to authenticated using ((select public.my_role()) = 'admin');
create policy sales_guard on public.account_requests as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales') with check ((select public.my_role()) is distinct from 'sales');
revoke all on public.account_requests from public, anon, authenticated;
grant select on public.account_requests to authenticated;   -- rows change only through the two functions below

create or replace function public.request_account(p_name text, p_email text, p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare nm text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
        em text := lower(btrim(coalesce(p_email, '')));
        ph text := regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g');
begin
  if length(nm) not between 2 and 80 or nm ~ '[<>[:cntrl:]]' then raise exception 'bad_name'; end if;
  if length(em) > 160 or em !~ '^[^@\s<>"'']+@[^@\s<>"'']+\.[^@\s<>"'']+$' then raise exception 'bad_email'; end if;
  if ph !~ '^\+?[0-9]{8,15}$' then raise exception 'bad_phone'; end if;
  perform pg_advisory_xact_lock(hashtext('nabiad_account_requests'));   -- count and insert as one step
  if (select count(*) from public.account_requests where created_at > now() - interval '1 hour') >= 10
     or (select count(*) from public.account_requests where created_at > now() - interval '1 day') >= 30 then
    raise exception 'too_many_requests';
  end if;
  -- an email with a login or an open request gets the same silent answer, and uses the limits, like a new one
  insert into public.account_requests(name, email, phone, status) values (nm, em, ph,
    case when exists (select 1 from auth.users u where lower(u.email) = em)
           or exists (select 1 from public.account_requests r where r.email = em and r.status = 'pending') then 'known' else 'pending' end);
end $$;
revoke all on function public.request_account(text, text, text) from public;
grant execute on function public.request_account(text, text, text) to anon, authenticated;

create or replace function public.account_request_decide(p_id uuid, p_approve boolean, p_password text default null, p_role text default null, p_name text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare r public.account_requests; uid uuid; who text;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_approve is null then raise exception 'bad_decision'; end if;
  select * into r from public.account_requests where id = p_id for update;
  if not found or r.status <> 'pending' then raise exception 'request_closed'; end if;
  select name into who from public.profiles where id = auth.uid();
  if p_approve then
    if p_role is null then raise exception 'bad_role'; end if;
    uid := public.admin_create_user(r.email, p_password, coalesce(nullif(btrim(p_name), ''), r.name), p_role);   -- checks password, role and email, writes its own audit row
  end if;
  update public.account_requests set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = coalesce(who, 'admin'), decided_at = now(), user_id = uid where id = p_id;
  insert into public.audit_log(user_name, tbl, action, row_key, old, new)
    values (coalesce(who, 'admin'), 'account_requests', 'update', r.email, jsonb_build_object('status', 'pending'),
            jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end, 'name', r.name));
  return uid;
end $$;
revoke all on function public.account_request_decide(uuid, boolean, text, text, text) from public, anon;
grant execute on function public.account_request_decide(uuid, boolean, text, text, text) to authenticated;

commit;
notify pgrst, 'reload schema';
