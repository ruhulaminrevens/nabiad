-- NABIAD: Group Finance Command Center, company-wise BI from the Tally mirror (Milestone 2, phase CC-2).
--
-- What it gives: for each Tally company, for a chosen date range, sales, purchase, expense (Direct + Indirect
-- Expenses, plus the company's own expense sub-groups), cash in/out, bank in/out, a monthly trend and the
-- biggest expense heads. The Admin and the Boss can read it; nobody else.
--
-- How:
--   * tally_ledger_month holds one row per company, ledger and month: debit total, credit total, voucher lines.
--     It is rebuilt from tally_vouchers by tally_bi_refresh(), which cron runs every 15 minutes but which only
--     recomputes when the Tally tables changed (same change signature as the Tally summary refresh,
--     tally_input_sig(), from schema_tally_snapshot_skip_unchanged.sql). The Bridge syncs about once a day, so
--     the full rebuild (about 6 s on 2026-12-02 data) normally runs once a day; the other runs return at once.
--   * group_bi(from, to) reads only that small table plus tally_ledgers, so the dashboard call stays fast.
--   * Sign convention checked on production 2026-12-02: in tally_vouchers.entries a negative amount is a debit,
--     a positive amount is a credit. For one company over 1-Jan-26 to 24-Nov-26, sales, purchase and indirect
--     expenses computed this way equal its Tally P&L exactly.
--   * Cancelled and deleted vouchers are left out, as in Tally reports. So are non-accounting voucher types
--     (orders, stock journals, BoM / manufacturing, physical stock, delivery / receipt notes, memorandum,
--     reversing journals): on 2026-12-02 the mirror held 231 Sales Order vouchers (2023) whose entries name sales
--     ledgers; counting them would overstate sales.
--   * Missing data is never shown as zero: a figure is null when the company has no ledger of that kind in the
--     mirror (for example no ledger under Bank Accounts), and the app shows "not available".
--   * Freshness: last voucher date, first voucher date (coverage), last voucher write and the last SUCCESSFUL
--     Bridge sync (tally_sync_runs) are returned separately. A company with no new Tally entries still syncs.
--
-- Limits (shown in the app as "approximate" where they apply):
--   * tally_ledgers only stores each ledger's immediate parent group, not the group tree, so a ledger under a
--     company's own expense sub-group (for example "<area> All Expenses") is counted as expense by its group
--     name (contains "exp", "salar", "bank charge" or "interest", and not "(ASSET)"). Those amounts are returned
--     separately as xexp so the app can mark them. The exact roll-up comes with the Bridge group-tree update.
--   * Collection, market due and inter-company dues need the group tree and opening balances; not in this file.
--
-- Safety: read-only for every financial table. Adds one summary table (no API access), one state row in
-- tally_refresh_state, two functions and one cron job. No change to the Bridge, RLS of existing tables or
-- existing functions.
--
-- Apply: owner approval, then run in the SQL Editor. No backup needed (no existing data is changed).
-- Safe to apply twice. The first build runs at the end of this file.
-- Verify afterwards (read-only):
--   select count(*), min(m), max(m) from public.tally_ledger_month;
--   select job, computed_at, checked_at, skipped from public.tally_refresh_state where job = 'group_bi';
-- Rollback:
--   select cron.unschedule('tally_bi_refresh'); delete from public.tally_refresh_state where job = 'group_bi';
--   drop function public.group_bi(date, date); drop function public.tally_bi_refresh(boolean);
--   drop function public.tally_bi_class(text); drop function public.tally_bi_non_accounting(text); drop table public.tally_ledger_month; drop table public.tally_bi_company;

create table if not exists public.tally_ledger_month (
  company text not null,
  ledger text not null,
  m date not null,                 -- first day of the month
  dr numeric not null default 0,   -- debit total (positive number)
  cr numeric not null default 0,   -- credit total (positive number)
  n integer not null default 0,    -- voucher lines
  primary key (company, m, ledger)
);
alter table public.tally_ledger_month enable row level security;
revoke all on public.tally_ledger_month from anon, authenticated;

create table if not exists public.tally_bi_company (
  company text primary key,
  last_vdate date,
  first_vdate date,
  last_synced_at timestamptz,
  vouchers bigint not null default 0
);
alter table public.tally_bi_company add column if not exists first_vdate date;
alter table public.tally_bi_company enable row level security;
revoke all on public.tally_bi_company from anon, authenticated;

-- Which BI bucket a ledger's parent group belongs to. Tally primary group names are matched exactly.
create or replace function public.tally_bi_class(p_parent text)
returns text language sql immutable set search_path = public as $$
  select case
    when p_parent = 'Sales Accounts' then 'sales'
    when p_parent = 'Purchase Accounts' then 'purchase'
    when p_parent = 'Direct Expenses' then 'dexp'
    when p_parent = 'Indirect Expenses' then 'iexp'
    when p_parent = 'Cash-in-hand' then 'cash'
    when p_parent in ('Bank Accounts', 'Bank OD A/c') or p_parent ~* '^bank (od|cc)' then 'bank'
    when p_parent is null or p_parent in ('Direct Incomes', 'Indirect Incomes', 'Sundry Debtors', 'Sundry Creditors', 'Current Assets',
      'Current Liabilities', 'Capital Account', 'Loans (Liability)', 'Loans & Advances (Asset)', 'Fixed Assets', 'Investments',
      'Duties & Taxes', 'Provisions', 'Stock-in-Hand', 'Deposits (Asset)', 'Misc. Expenses (ASSET)', 'Secured Loans',
      'Unsecured Loans', 'Reserves & Surplus', 'Suspense A/c', 'Branch / Divisions') then 'other'
    when p_parent ~* '\(asset\)' then 'other'
    when p_parent ~* '(exp|salar|bank charge|interest)' then 'xexp'
    else 'other' end
$$;
revoke all on function public.tally_bi_class(text) from public, anon;

-- Voucher types that carry no accounting effect (Tally inventory / order / memo types and the company's BoM types).
create or replace function public.tally_bi_non_accounting(p_vtype text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_vtype ~* '(order|stock journal|physical stock|bom|mixture|finish(ed)? goods?|delivery note|receipt note|rejections? (in|out)|memorandum|reversing journal|attendance|payroll)', false)
$$;
revoke all on function public.tally_bi_non_accounting(text) from public, anon;

create or replace function public.tally_bi_refresh(p_force boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing, so a write during the build triggers the next one
  st record;
begin
  if not pg_try_advisory_xact_lock(hashtext('tally_bi_refresh')) then return; end if;
  select * into st from tally_refresh_state where job = 'group_bi' for update;
  if not p_force and found and st.sig = v_sig and st.computed_at > now() - interval '24 hours' then
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'group_bi';
    return;
  end if;
  delete from tally_ledger_month;
  insert into tally_ledger_month (company, ledger, m, dr, cr, n)
  select v.company, x->>'ledger', date_trunc('month', v.vdate)::date,
         coalesce(sum(-(x->>'amount')::numeric) filter (where (x->>'amount')::numeric < 0), 0),
         coalesce(sum((x->>'amount')::numeric) filter (where (x->>'amount')::numeric > 0), 0),
         count(*)
    from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) x
   where not v.deleted and not v.cancelled and v.vdate is not null and jsonb_typeof(v.entries) = 'array'
     and not public.tally_bi_non_accounting(v.vtype)
     and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'
   group by 1, 2, 3;
  delete from tally_bi_company;
  insert into tally_bi_company (company, last_vdate, first_vdate, last_synced_at, vouchers)
  select company, max(vdate) filter (where not deleted and not cancelled), min(vdate) filter (where not deleted and not cancelled),
         max(synced_at), count(*) filter (where not deleted and not cancelled)
    from tally_vouchers group by company;
  insert into tally_refresh_state (job, sig, computed_at, checked_at) values ('group_bi', v_sig, now(), now())
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at;
end $$;
revoke all on function public.tally_bi_refresh(boolean) from public, anon, authenticated;

-- Company-wise BI for the Command Center. Admin and Boss only. Range at most about two years.
create or replace function public.group_bi(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_from date := date_trunc('month', p_from)::date; v_to date := date_trunc('month', p_to)::date;
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then
    raise exception 'admin or boss only' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 800 then
    raise exception 'bad date range' using errcode = '22023';
  end if;
  return (
    with has as (
      select company, bool_or(k = 'sales') as s, bool_or(k = 'purchase') as p, bool_or(k in ('dexp', 'iexp', 'xexp')) as e,
             bool_or(k = 'cash') as c, bool_or(k = 'bank') as b
        from (select company, public.tally_bi_class(parent) as k from tally_ledgers) x group by company),
    sync as (
      select company, max(finished_at) filter (where ok) as last_ok_sync, max(started_at) as last_run,
             (array_agg(ok order by started_at desc))[1] as last_run_ok
        from tally_sync_runs group by company),
    lm as (
      select lm.company, lm.ledger, lm.m, lm.dr, lm.cr, l.parent, public.tally_bi_class(l.parent) as k
        from tally_ledger_month lm left join tally_ledgers l on l.company = lm.company and l.name = lm.ledger
       where lm.m between v_from and v_to),
    per as (
      select company,
             round(sum(cr - dr) filter (where k = 'sales'), 2) as sales,
             round(sum(dr - cr) filter (where k = 'purchase'), 2) as purchase,
             round(sum(dr - cr) filter (where k = 'dexp'), 2) as dexp,
             round(sum(dr - cr) filter (where k = 'iexp'), 2) as iexp,
             round(sum(dr - cr) filter (where k = 'xexp'), 2) as xexp,
             round(sum(dr) filter (where k = 'cash'), 2) as cash_in,
             round(sum(cr) filter (where k = 'cash'), 2) as cash_out,
             round(sum(dr) filter (where k = 'bank'), 2) as bank_in,
             round(sum(cr) filter (where k = 'bank'), 2) as bank_out
        from lm group by company),
    mon as (
      select company, jsonb_agg(jsonb_build_object('m', to_char(m, 'YYYY-MM'), 'sales', s, 'purchase', p, 'expense', e) order by m) as months
        from (select company, m, round(coalesce(sum(cr - dr) filter (where k = 'sales'), 0), 2) as s,
                     round(coalesce(sum(dr - cr) filter (where k = 'purchase'), 0), 2) as p,
                     round(coalesce(sum(dr - cr) filter (where k in ('dexp', 'iexp', 'xexp')), 0), 2) as e
                from lm group by company, m) x group by company),
    heads as (
      select company, jsonb_agg(jsonb_build_object('head', head, 'amt', amt, 'approx', approx) order by amt desc) as top_exp
        from (select company, head, approx, amt, row_number() over (partition by company order by amt desc) as rn
                from (select company, case when k = 'xexp' then parent else ledger end as head, k = 'xexp' as approx,
                             round(sum(dr - cr), 2) as amt
                        from lm where k in ('dexp', 'iexp', 'xexp') group by 1, 2, 3) h where amt > 0) r
       where rn <= 8 group by company)
    select jsonb_build_object(
      'from', p_from, 'to', p_to,
      'refreshed_at', (select checked_at from tally_refresh_state where job = 'group_bi'),
      'computed_at', (select computed_at from tally_refresh_state where job = 'group_bi'),
      'companies', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'company', c.company, 'last_vdate', c.last_vdate, 'first_vdate', c.first_vdate, 'last_synced_at', c.last_synced_at,
                 'last_ok_sync', sync.last_ok_sync, 'last_run', sync.last_run, 'last_run_ok', sync.last_run_ok, 'vouchers', c.vouchers,
                 'sales', case when has.s then coalesce(per.sales, 0) end, 'purchase', case when has.p then coalesce(per.purchase, 0) end,
                 'dexp', case when has.e then coalesce(per.dexp, 0) end, 'iexp', case when has.e then coalesce(per.iexp, 0) end,
                 'xexp', case when has.e then coalesce(per.xexp, 0) end,
                 'expense', case when has.e then coalesce(per.dexp, 0) + coalesce(per.iexp, 0) + coalesce(per.xexp, 0) end,
                 'cash_in', case when has.c then coalesce(per.cash_in, 0) end, 'cash_out', case when has.c then coalesce(per.cash_out, 0) end,
                 'bank_in', case when has.b then coalesce(per.bank_in, 0) end, 'bank_out', case when has.b then coalesce(per.bank_out, 0) end,
                 'months', coalesce(mon.months, '[]'::jsonb), 'top_exp', coalesce(heads.top_exp, '[]'::jsonb)) order by c.company)
          from tally_bi_company c left join has using (company) left join sync using (company) left join per using (company) left join mon using (company) left join heads using (company)), '[]'::jsonb))
  );
end $$;
revoke all on function public.group_bi(date, date) from public, anon;
grant execute on function public.group_bi(date, date) to authenticated;

-- first build now, then every 15 minutes (returns at once when Tally did not change)
do $$ begin perform public.tally_bi_refresh(true); end $$;
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    -- cron.schedule with an existing job name updates that job, so applying twice keeps one job
    perform cron.schedule('tally_bi_refresh', '7,22,37,52 * * * *', 'select public.tally_bi_refresh()');
  end if;
end $$;
