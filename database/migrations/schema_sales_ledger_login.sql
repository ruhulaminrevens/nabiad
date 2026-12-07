-- NABIAD: Sales Team phase 2 (v6.248): Tally ledger for sales logins + login security options.
--
-- What it gives:
--   1. Tally ledger for a sales login, limited to the Tally groups the Admin gave it (Admin → Users → Party groups):
--        sales_ledger_balances(company, from, to, user)  same shape as tally_ledger_balances (schema_tally_ledger_balances.sql),
--                                                        but only the login's ledgers; company = null lists its companies
--        sales_ledger_book(company, ledger, from, to, user) same shape as tally_ledger_book, only for a ledger in scope
--      `user` is the sales login whose scope is used: the caller's own (null), or any sales login for the Admin
--      ("view as user"). Same numbers as the Admin's Parties page: same rules, same tables.
--   2. Login security options for sales logins, all OFF until the Admin turns them on (Admin → Users & Security →
--      Sign-ins & security → "Sales login security"):
--        sales_email  email verified once with a code/link sent to it (proof: a fresh email-OTP sign-in, mark_email_verified)
--        sales_phone  phone verified once with an SMS code (Supabase phone change; auth.users.phone_confirmed_at)
--        sales_2fa    Google Authenticator (TOTP) 2FA required: the session must be aal2
--      The database enforces them: while one is on and not met, api_request_guard lets a sales login reach only the
--      few paths the app needs to sign in and verify (own profile, brand, my_login_status, mark_email_verified ...).
--      Admin, Boss and Staff are not affected (their 2FA rules stay as they are).
--   Tables: app_login_policy (one row, everyone reads, the Admin changes it through admin_set_login_policy, audit-logged)
--           login_verifications (email verified at; own row and Admin/Boss read; written only by mark_email_verified).
--
-- Before turning options on (Supabase dashboard, not this file):
--   email: Authentication → SMTP Settings: a custom SMTP sender (the built-in one only mails project members, a few
--          per hour); Email Templates → Magic Link: include {{ .Token }} so the mail carries the 6-digit code.
--   phone: Authentication → Providers → Phone: an SMS provider (Twilio, Vonage, MessageBird, Textlocal or a Send SMS hook).
--
-- Needs schema_sales_role.sql (51) and schema_tally_ledger_balances.sql (49). Safe to run twice.
-- Run after a backup: select make_backup('manual');
-- Verify (read-only):
--   select proname from pg_proc where proname in ('sales_ledger_balances','sales_ledger_book','my_login_status','mark_email_verified',
--     'admin_set_login_policy','admin_login_status','admin_reset_login_verification');   -- 7 rows
--   select * from public.app_login_policy;   -- one row, all false
-- Rollback (in this order):
--   run schema_sales_role.sql section 4 (api_request_guard) again, or: update public.app_login_policy set sales_email = false,
--   sales_phone = false, sales_2fa = false;  then drop function public.sales_ledger_balances(text,date,date,uuid),
--   public.sales_ledger_book(text,text,date,date,uuid), public.my_login_status(), public.mark_email_verified(),
--   public.admin_set_login_policy(boolean,boolean,boolean), public.admin_login_status(), public.admin_reset_login_verification(uuid,text),
--   public.sales_scope_user(uuid); drop table public.login_verifications, public.app_login_policy;
begin;

-- 0) whose scope: the caller (a sales login), or any sales login when the Admin asks ("view as user")
create or replace function public.sales_scope_user(p_user uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := coalesce(p_user, auth.uid());
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if u is distinct from auth.uid() and public.my_role() is distinct from 'admin' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = u and role = 'sales' and active) then raise exception 'not_sales_user' using errcode = '42501'; end if;
  return u;
end $$;
revoke all on function public.sales_scope_user(uuid) from public, anon, authenticated;

-- 1a) ledger balances of the login's ledgers (rules as tally_ledger_balances; ledgers outside the scope are never read out)
create or replace function public.sales_ledger_balances(p_company text default null, p_from date default null, p_to date default null, p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := public.sales_scope_user(p_user);
  t date := coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date);
  f date := coalesce(p_from, date_trunc('month', coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date))::date);
  fm date;
  tm date;
begin
  if f > t or t - f > 1900 then
    raise exception 'bad date range' using errcode = '22023';
  end if;
  fm := date_trunc('month', f)::date;
  tm := date_trunc('month', t)::date;

  if p_company is null then
    return jsonb_build_object('companies', coalesce((
      select jsonb_agg(jsonb_build_object('company', s.company, 'ledgers', s.n, 'first_vdate', b.first_vdate,
                                          'last_vdate', b.last_vdate, 'synced_at', b.last_synced_at) order by s.company)
        from (select x.company, count(*) as n from public.sales_ledgers_of(u) x group by x.company) s
        left join tally_bi_company b on b.company = s.company), '[]'::jsonb));
  end if;
  if not exists (select 1 from sales_group_access a where a.user_id = u and a.company = p_company) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  return (
    with recursive
    sl as (select x.ledger from public.sales_ledgers_of(u) x where x.company = p_company),
    gt as (
      select g.name, g.name as top, 0 as d
        from tally_groups g where g.company = p_company and coalesce(g.parent, '') in ('', 'Primary')
      union all
      select g.name, gt.top, gt.d + 1
        from tally_groups g join gt on g.parent = gt.name
       where g.company = p_company and gt.d < 30 and g.name <> g.parent),
    tops as (select distinct on (name) name, top from gt order by name, d),
    raw as (
      select x->>'ledger' as ledger, v.vdate, (x->>'amount')::numeric as amt
        from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) x
       where v.company = p_company and v.vdate >= fm and v.vdate <= t
         and (v.vdate < (fm + interval '1 month')::date or v.vdate >= tm)
         and not v.deleted and not v.cancelled and jsonb_typeof(v.entries) = 'array'
         and not public.tally_bi_non_accounting(v.vtype)
         and x->>'ledger' in (select ledger from sl) and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'),
    mv as (
      select ledger, sum(cr - dr) as pre, 0::numeric as dr, 0::numeric as cr, 0 as n
        from tally_ledger_month where company = p_company and m < fm and ledger in (select ledger from sl) group by ledger
      union all
      select ledger, sum(amt) filter (where vdate < f),
             coalesce(sum(-amt) filter (where vdate >= f and amt < 0), 0),
             coalesce(sum(amt) filter (where vdate >= f and amt > 0), 0),
             (count(*) filter (where vdate >= f))::int
        from raw group by ledger
      union all
      select ledger, 0, sum(dr), sum(cr), sum(n)::int
        from tally_ledger_month where company = p_company and m > fm and m < tm and ledger in (select ledger from sl) group by ledger),
    agg as (
      select ledger, coalesce(sum(pre), 0) as pre, sum(dr) as dr, sum(cr) as cr, sum(n)::int as n from mv group by ledger),
    led as (
      select l.name as ledger, l.parent, coalesce(tp.top, l.parent) as grp, l.opening as master_opening,
             coalesce(l.opening, 0) + coalesce(a.pre, 0) as opening,
             coalesce(a.dr, 0) as dr, coalesce(a.cr, 0) as cr, coalesce(a.n, 0) as n
        from tally_ledgers l
        left join agg a on a.ledger = l.name
        left join tops tp on tp.name = l.parent
       where l.company = p_company and l.name in (select ledger from sl))
    select jsonb_build_object(
      'company', p_company, 'from', f, 'to', t, 'scoped', true,
      'first_vdate', (select first_vdate from tally_bi_company where company = p_company),
      'last_vdate', (select last_vdate from tally_bi_company where company = p_company),
      'synced_at', (select last_synced_at from tally_bi_company where company = p_company),
      'month_built_at', (select computed_at from tally_refresh_state where job = 'group_bi'),
      'tree', exists (select 1 from tally_groups where company = p_company),
      'opening_known', exists (select 1 from tally_ledgers where company = p_company and opening is not null),
      'rows', coalesce((select jsonb_agg(jsonb_build_object(
          'ledger', ledger, 'parent', parent, 'grp', grp, 'opening', round(opening, 2), 'dr', round(dr, 2), 'cr', round(cr, 2),
          'closing', round(opening + cr - dr, 2), 'n', n, 'unknown', false, 'no_master_opening', master_opening is null)
          order by grp nulls last, parent nulls last, ledger) from led), '[]'::jsonb))
  );
end $$;
revoke all on function public.sales_ledger_balances(text, date, date, uuid) from public, anon;
grant execute on function public.sales_ledger_balances(text, date, date, uuid) to authenticated;

-- 1b) one ledger in scope: opening, lines (max 3,000; totals cover all), closing (rules as tally_ledger_book)
create or replace function public.sales_ledger_book(p_company text, p_ledger text, p_from date default null, p_to date default null, p_user uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  u uuid := public.sales_scope_user(p_user);
  t date := coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date);
  f date := coalesce(p_from, date_trunc('month', coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date))::date);
  fm date;
  op numeric;
begin
  if p_company is null or p_ledger is null then
    raise exception 'company and ledger are required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.sales_ledgers_of(u) x where x.company = p_company and x.ledger = p_ledger) then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if f > t or t - f > 1900 then
    raise exception 'bad date range' using errcode = '22023';
  end if;
  fm := date_trunc('month', f)::date;
  select coalesce((select opening from tally_ledgers where company = p_company and name = p_ledger), 0)
       + coalesce((select sum(cr - dr) from tally_ledger_month where company = p_company and ledger = p_ledger and m < fm), 0)
       + coalesce((select sum((x->>'amount')::numeric)
                     from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) x
                    where v.company = p_company and v.vdate >= fm and v.vdate < f
                      and not v.deleted and not v.cancelled and jsonb_typeof(v.entries) = 'array'
                      and not public.tally_bi_non_accounting(v.vtype)
                      and x->>'ledger' = p_ledger and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'), 0)
    into op;
  return (
    with m as (
      select v.vdate, v.vtype, v.vno, v.narration, v.guid, (e->>'amount')::numeric as amt,
             (select string_agg(distinct x->>'ledger', ' · ') from jsonb_array_elements(v.entries) x where x->>'ledger' is distinct from p_ledger) as other
        from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) e
       where v.company = p_company and v.vdate >= f and v.vdate <= t
         and not v.deleted and not v.cancelled and jsonb_typeof(v.entries) = 'array'
         and not public.tally_bi_non_accounting(v.vtype)
         and e->>'ledger' = p_ledger and (e->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'),
    tot as (select count(*) as n, coalesce(sum(case when amt < 0 then -amt else 0 end), 0) as dr,
                   coalesce(sum(case when amt > 0 then amt else 0 end), 0) as cr from m),
    pg as (select * from m order by vdate, vno, guid limit 3000)
    select jsonb_build_object(
      'company', p_company, 'ledger', p_ledger, 'from', f, 'to', t,
      'parent', (select parent from tally_ledgers where company = p_company and name = p_ledger),
      'opening', round(op, 2), 'dr', (select dr from tot), 'cr', (select cr from tot), 'n', (select n from tot),
      'closing', round(op + (select cr - dr from tot), 2), 'truncated', (select n from tot) > 3000,
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) - 'guid' order by pg.vdate, pg.vno, pg.guid) from pg), '[]'::jsonb))
  );
end $$;
revoke all on function public.sales_ledger_book(text, text, date, date, uuid) from public, anon;
grant execute on function public.sales_ledger_book(text, text, date, date, uuid) to authenticated;

-- 2) login security options (all off until the Admin turns them on)
create table if not exists public.app_login_policy (
  id int primary key default 1 check (id = 1),
  sales_email boolean not null default false,
  sales_phone boolean not null default false,
  sales_2fa boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now());
insert into public.app_login_policy(id) values (1) on conflict (id) do nothing;
alter table public.app_login_policy enable row level security;
drop policy if exists alp_read on public.app_login_policy;
create policy alp_read on public.app_login_policy for select to authenticated using (true);
drop policy if exists sales_guard on public.app_login_policy;
create policy sales_guard on public.app_login_policy as restrictive for all to authenticated
  using (true) with check ((select public.my_role()) is distinct from 'sales');
revoke all on public.app_login_policy from anon, authenticated;
grant select on public.app_login_policy to authenticated;

create table if not exists public.login_verifications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  email text,
  email_verified_at timestamptz,
  updated_at timestamptz not null default now());
alter table public.login_verifications enable row level security;
drop policy if exists lv_read on public.login_verifications;
create policy lv_read on public.login_verifications for select to authenticated
  using (public.my_role() in ('admin','boss') or user_id = (select auth.uid()));
drop policy if exists sales_guard on public.login_verifications;
create policy sales_guard on public.login_verifications as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales' or user_id = (select auth.uid()))
  with check ((select public.my_role()) is distinct from 'sales');
revoke all on public.login_verifications from anon, authenticated;
grant select on public.login_verifications to authenticated;

-- the signed-in user's own status (any role; the sales app checks it at start)
create or replace function public.my_login_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare pol public.app_login_policy; em text; ph text; phc timestamptz; ev timestamptz;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into pol from public.app_login_policy where id = 1;
  select u.email, u.phone, u.phone_confirmed_at into em, ph, phc from auth.users u where u.id = auth.uid();
  select v.email_verified_at into ev from public.login_verifications v where v.user_id = auth.uid() and lower(v.email) = lower(em);
  return jsonb_build_object(
    'policy', jsonb_build_object('sales_email', coalesce(pol.sales_email, false), 'sales_phone', coalesce(pol.sales_phone, false), 'sales_2fa', coalesce(pol.sales_2fa, false)),
    'role', public.my_role(), 'email', em, 'email_verified', ev is not null, 'email_verified_at', ev,
    'phone', ph, 'phone_verified', phc is not null, 'aal', coalesce(auth.jwt()->>'aal', 'aal1'));
end $$;

-- email proof: the session was made by an email code or link within the last 30 minutes (amr claim signed by Supabase Auth)
create or replace function public.mark_email_verified() returns boolean
language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr', '[]'::jsonb)) a
                  where a->>'method' in ('otp', 'magiclink')
                    and coalesce((a->>'timestamp')::bigint, 0) > extract(epoch from now())::bigint - 1800) then
    raise exception 'email_code_needed' using errcode = '42501';
  end if;
  select u.email into em from auth.users u where u.id = auth.uid();
  insert into public.login_verifications(user_id, email, email_verified_at, updated_at) values (auth.uid(), em, now(), now())
    on conflict (user_id) do update set email = excluded.email, email_verified_at = excluded.email_verified_at, updated_at = now();
  insert into public.audit_log(user_name, tbl, action, row_key, new)
    values ((select name from public.profiles where id = auth.uid()), 'users', 'update', em, jsonb_build_object('event', 'email_verified'));
  return true;
end $$;

-- the Admin turns options on or off (audit-logged)
create or replace function public.admin_set_login_policy(p_email boolean, p_phone boolean, p_2fa boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare before jsonb; after jsonb;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'admin_only' using errcode = '42501'; end if;
  select jsonb_build_object('sales_email', sales_email, 'sales_phone', sales_phone, 'sales_2fa', sales_2fa) into before from public.app_login_policy where id = 1;
  insert into public.app_login_policy(id, sales_email, sales_phone, sales_2fa, updated_by, updated_at)
    values (1, coalesce(p_email, false), coalesce(p_phone, false), coalesce(p_2fa, false), (select name from public.profiles where id = auth.uid()), now())
    on conflict (id) do update set sales_email = excluded.sales_email, sales_phone = excluded.sales_phone, sales_2fa = excluded.sales_2fa,
      updated_by = excluded.updated_by, updated_at = now();
  after := jsonb_build_object('sales_email', coalesce(p_email, false), 'sales_phone', coalesce(p_phone, false), 'sales_2fa', coalesce(p_2fa, false));
  insert into public.audit_log(user_name, tbl, action, row_key, old, new)
    values ((select name from public.profiles where id = auth.uid()), 'users', 'update', 'login_policy', before, after || jsonb_build_object('event', 'login_policy_changed'));
  return after;
end $$;

-- the Admin sees each sales login's verification state
create or replace function public.admin_login_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'admin' then raise exception 'admin_only' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('user_id', p.id,
      'email_verified', v.email_verified_at is not null and lower(v.email) = lower(u.email), 'email_verified_at', v.email_verified_at,
      'phone', u.phone, 'phone_verified', u.phone_confirmed_at is not null,
      'has_2fa', exists (select 1 from auth.mfa_factors f where f.user_id = p.id and f.status = 'verified')))
    from public.profiles p join auth.users u on u.id = p.id left join public.login_verifications v on v.user_id = p.id
    where p.role = 'sales'), '[]'::jsonb);
end $$;

-- the Admin clears a login's email or phone verification (it is asked again at the next start)
create or replace function public.admin_reset_login_verification(p_user uuid, p_what text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'admin' then raise exception 'admin_only' using errcode = '42501'; end if;
  if p_what = 'email' then delete from public.login_verifications where user_id = p_user;
  elsif p_what = 'phone' then update auth.users set phone = null, phone_confirmed_at = null, phone_change = '', phone_change_token = '' where id = p_user;
  else raise exception 'bad_kind'; end if;
  insert into public.audit_log(user_name, tbl, action, row_key, new)
    values ((select name from public.profiles where id = auth.uid()), 'users', 'update', p_user::text, jsonb_build_object('event', 'login_verification_reset', 'what', p_what));
  return true;
end $$;

revoke all on function public.my_login_status(), public.mark_email_verified(), public.admin_set_login_policy(boolean, boolean, boolean),
  public.admin_login_status(), public.admin_reset_login_verification(uuid, text) from public, anon;
grant execute on function public.my_login_status(), public.mark_email_verified(), public.admin_set_login_policy(boolean, boolean, boolean),
  public.admin_login_status(), public.admin_reset_login_verification(uuid, text) to authenticated;

-- 3) API gate: sign-in paths first, then the login options, then the sales allowlist (now with the ledger)
create or replace function public.api_request_guard() returns void
language plpgsql stable security definer set search_path = '' as $$
declare p text; pol public.app_login_policy;
begin
  if auth.uid() is null or public.my_role() is distinct from 'sales' then return; end if;
  p := btrim(coalesce(current_setting('request.path', true), ''), '/');
  -- what the app needs to start, sign in and verify, whatever the options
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
      'dist_asms', 'dist_parties', 'dist_collections', 'dist_opening', 'dist_sales_reg',
      'inv_items', 'inv_orders', 'sales_group_access', 'app_login_policy', 'login_verifications',
      'rpc/sales_party_scope', 'rpc/sales_ledger_balances', 'rpc/sales_ledger_book', 'rpc/set_my_name']) then
    return;
  end if;
  raise exception 'sales_not_allowed' using errcode = '42501', detail = p;
end $$;
revoke all on function public.api_request_guard() from public;
grant execute on function public.api_request_guard() to anon, authenticated;

commit;
notify pgrst, 'reload schema';
