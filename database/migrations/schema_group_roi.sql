-- NABIAD: company-wise ROI (return on investment) for the Group Finance Command Center.
--
-- What it gives: group_roi(from, to) returns, for each Tally company, the month-by-month figures the ROI page needs:
--   investment parts (net balance of the group ledgers, accumulated profit, stock), profit, interest, sales and
--   customer dues. The Admin and the Boss can read it; nobody else.
--
-- The formula (owner decision 2026-12-25, the same for every company):
--   Investment on a date = net credit balance of ALL group (inter-company) ledgers in that company's books
--                        + accumulated profit (every P&L ledger since the books began + closing stock).
--   That equals the company's own operating net assets, so the function also returns the other side of the books
--   (`oth`): hq + cum + oth must be 0. A difference means the opening entries of that company are not complete.
--   ROI = profit of the period / average of the month-end investments. The app does this last step (src/roi.js).
--
-- How:
--   * Which ledger or group plays which part is DATA, not code: new table tally_roi_rules (company, ledger or group,
--     name, role). Roles: 'group' = a ledger with another group company or the head office, 'debtors' = customer
--     dues, 'interest' = interest cost (for ROI before interest). A group rule covers its whole sub-tree. The Admin
--     changes the list in the app through group_roi_set_rule(). Only Chawkbazar is filled in here; every other
--     company answers "not set up" and shows no figure until the owner has confirmed its ledgers. Nothing is guessed.
--   * A 'debtors' group may hold a ledger of a group company: 'group' wins, so it is never counted as a customer.
--   * Whole months come from tally_ledger_month (schema_group_bi.sql); a month that is only partly in the range is
--     read from tally_vouchers. Same rules as group_bi: cancelled, deleted and non-accounting vouchers are
--     left out; negative entry amount = debit.
--   * Stock (tally_stock) exists only at month ends. A row without stock has stock = null, so the app shows
--     no investment or profit for it instead of a wrong one. Opening stock kept on a Stock-in-hand ledger is
--     returned as `stock0`: it was there before the books began, so the app takes it off the accumulated profit.
--   * Dues are null while the list names no customer group. A company without its Tally group tree stays "not set up".
--   * Figures are sums of one company's own books. Nothing is added across companies here.
--
-- Safety: read-only for every financial table. Adds one small table and two functions. No change to existing rows,
-- existing functions or the Bridge.
--
-- Apply: owner approval, then in the SQL Editor, after schema_group_pl.sql (backup first):
--   select make_backup('manual');
--   (then this whole file; safe to run twice, the Admin's later changes to the list are kept)
-- Verify afterwards (read-only):
--   select company, role, kind, name from public.tally_roi_rules order by 1, 2, 4;   -- 5 Chawkbazar rows
-- Rollback:
--   drop function public.group_roi(date, date); drop function public.group_roi_set_rule(text, text, text, text, boolean);
--   drop table public.tally_roi_rules;

do $$
begin
  if to_regclass('public.tally_ledger_month') is null or to_regclass('public.tally_groups') is null
     or to_regclass('public.tally_stock') is null or to_regprocedure('public.tally_pl_ledger_kinds()') is null then
    raise exception 'Preflight failed: run schema_group_bi.sql and schema_group_pl.sql first.';
  end if;
  -- Starting list, only when the table is new: a second run never brings back a line the Admin removed.
  if to_regclass('public.tally_roi_rules') is null then
    create table public.tally_roi_rules (
      company text not null,
      kind text not null check (kind in ('ledger', 'group')),
      name text not null check (length(btrim(name)) between 1 and 200),
      role text not null check (role in ('group', 'debtors', 'interest')),
      updated_by uuid,
      updated_at timestamptz not null default now(),
      primary key (company, kind, name, role)
    );
    insert into public.tally_roi_rules (company, kind, name, role) values
      ('Nabiad-ChawkBazar-2026', 'ledger', 'NABIAD-CASH & BANK', 'group'),
      ('Nabiad-ChawkBazar-2026', 'ledger', 'Nabiad Distribution LTD.', 'group'),
      ('Nabiad-ChawkBazar-2026', 'group', 'ChawkBazar Debtors', 'debtors'),
      ('Nabiad-ChawkBazar-2026', 'ledger', 'Bank Interest on Loan Payment', 'interest'),
      ('Nabiad-ChawkBazar-2026', 'ledger', 'ROI Interest Exp.', 'interest');
  end if;
end $$;

alter table public.tally_roi_rules enable row level security;
drop policy if exists sales_guard on public.tally_roi_rules;
create policy sales_guard on public.tally_roi_rules as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales') with check ((select public.my_role()) is distinct from 'sales');
revoke all on public.tally_roi_rules from public, anon, authenticated;  -- read and write only through the functions below

do $$
begin
  if to_regprocedure('public.audit_trg()') is not null then
    execute 'drop trigger if exists audit_tally_roi_rules on public.tally_roi_rules';
    execute 'create trigger audit_tally_roi_rules after insert or update or delete on public.tally_roi_rules
             for each row execute function public.audit_trg()';
  end if;
end $$;

-- Admin adds (p_on = true) or removes (false) one line of the list. A new line must name a ledger or group that is
-- in the Tally mirror now, so a typing mistake cannot change the investment silently.
create or replace function public.group_roi_set_rule(p_company text, p_kind text, p_name text, p_role text, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_company is null or p_name is null or p_on is null or p_kind is null or p_kind not in ('ledger', 'group')
     or p_role is null or p_role not in ('group', 'debtors', 'interest') then
    raise exception 'bad rule' using errcode = '22023';
  end if;
  if not p_on then
    delete from tally_roi_rules where company = p_company and kind = p_kind and name = p_name and role = p_role;
    return;
  end if;
  if not ((p_kind = 'ledger' and exists (select 1 from tally_ledgers where company = p_company and name = p_name))
       or (p_kind = 'group' and exists (select 1 from tally_groups where company = p_company and name = p_name))) then
    raise exception 'no such ledger or group in Tally: %', p_name using errcode = '22023';
  end if;
  insert into tally_roi_rules (company, kind, name, role, updated_by) values (p_company, p_kind, p_name, p_role, auth.uid())
  on conflict (company, kind, name, role) do nothing;
end $$;
revoke all on function public.group_roi_set_rule(text, text, text, text, boolean) from public, anon;
grant execute on function public.group_roi_set_rule(text, text, text, text, boolean) to authenticated;

-- Per company: `open` = balances at the end of the day before p_from, `rows` = one row per calendar month of the
-- range (the first and last may be part of a month). Signs: hq and cum are credit-positive (money the group put in,
-- profit made); debt is debit-positive (customers owe us); profit is before stock; interest is a cost.
create or replace function public.group_roi(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  fm date := date_trunc('month', p_from)::date;
  tm date := date_trunc('month', p_to)::date;
  cut_f boolean := p_from > date_trunc('month', p_from)::date;                              -- first month only in part
  cut_t boolean := p_to < (date_trunc('month', p_to) + interval '1 month - 1 day')::date;  -- last month only in part
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then
    raise exception 'admin or boss only' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 800 then
    raise exception 'bad date range' using errcode = '22023';
  end if;
  return (
    with recursive
    co as (
      select c.company, c.first_vdate, c.last_vdate,
             exists (select 1 from tally_roi_rules r where r.company = c.company and r.role = 'group')
               and exists (select 1 from tally_groups g where g.company = c.company) as ready,
             exists (select 1 from tally_roi_rules r where r.company = c.company and r.role = 'debtors') as has_debt
        from tally_bi_company c),
    -- groups named in the list, with everything below them
    sub as (
      select r.company, r.role, g.name, 0 as d
        from tally_roi_rules r join tally_groups g on g.company = r.company and g.name = r.name
       where r.kind = 'group'
      union
      select s.company, s.role, g.name, s.d + 1
        from sub s join tally_groups g on g.company = s.company and g.parent = s.name
       where s.d < 30 and g.name <> g.parent),
    stk as (
      select g.company, g.name, 0 as d from tally_groups g where lower(g.name) = 'stock-in-hand'
      union
      select s.company, g.name, s.d + 1 from stk s join tally_groups g on g.company = s.company and g.parent = s.name
       where s.d < 30 and g.name <> g.parent),
    tag as (
      select distinct l.company, l.name as ledger, r.role
        from tally_ledgers l join tally_roi_rules r on r.company = l.company and r.kind = 'ledger' and r.name = l.name
      union
      select distinct l.company, l.name, s.role
        from tally_ledgers l join sub s on s.company = l.company and s.name = l.parent),
    -- every ledger with its part: P&L ledgers first, then group ledgers, then customers; the rest is 'oth'
    led as (
      select l.company, l.name as ledger, coalesce(l.opening, 0) as opening, k.k,
             case when coalesce(k.k, 'other') <> 'other' then 'pl'
                  when exists (select 1 from tag t where t.company = l.company and t.ledger = l.name and t.role = 'group') then 'hq'
                  when exists (select 1 from tag t where t.company = l.company and t.ledger = l.name and t.role = 'debtors') then 'debt'
                  else 'oth' end as part,
             exists (select 1 from tag t where t.company = l.company and t.ledger = l.name and t.role = 'interest') as intr
        from tally_ledgers l join co on co.company = l.company and co.ready
        left join public.tally_pl_ledger_kinds() k on k.company = l.company and k.ledger = l.name),
    -- lines of a month that is only partly in the range, up to p_to
    edge as (
      select v.company, x->>'ledger' as ledger, date_trunc('month', v.vdate)::date as m, v.vdate, (x->>'amount')::numeric as amt
        from co join tally_vouchers v on v.company = co.company cross join lateral jsonb_array_elements(v.entries) x
       where co.ready and jsonb_typeof(v.entries) = 'array' and not v.deleted and not v.cancelled
         and not public.tally_bi_non_accounting(v.vtype)
         and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'
         and v.vdate <= p_to
         and ((cut_f and v.vdate >= fm and v.vdate < (fm + interval '1 month')::date) or (cut_t and v.vdate >= tm))),
    -- movement by month; everything before p_from has no month and goes to `open`
    mv as (
      select lm.company, lm.ledger, case when lm.m < fm then null else lm.m end as m, sum(lm.cr - lm.dr) as amt
        from tally_ledger_month lm join co on co.company = lm.company and co.ready
       where lm.m <= tm and not (cut_f and lm.m = fm) and not (cut_t and lm.m = tm) group by 1, 2, 3
      union all
      select company, ledger, case when vdate >= p_from then m end, amt from edge),
    -- a ledger missing from the master list still counts, as 'oth'
    mp as (
      select mv.company, mv.m, coalesce(led.part, 'oth') as part, coalesce(led.k, 'other') as k, coalesce(led.intr, false) as intr, sum(mv.amt) as amt
        from mv left join led on led.company = mv.company and led.ledger = mv.ledger group by 1, 2, 3, 4, 5
      union all
      select company, null, part, k, intr, sum(opening) from led group by 1, 3, 4, 5),
    cal as (
      select co.company, g.m::date as m,
             greatest(g.m::date, p_from) as f, least((g.m + interval '1 month - 1 day')::date, p_to) as t
        from co cross join generate_series(fm::timestamp, tm::timestamp, interval '1 month') g(m)
       where co.ready and (g.m + interval '1 month')::date > co.first_vdate),
    flow as (
      select cal.company, cal.m, cal.f, cal.t,
             coalesce(sum(mp.amt) filter (where mp.part = 'hq'), 0) as hq,
             coalesce(sum(mp.amt) filter (where mp.part = 'pl'), 0) as pl,
             coalesce(sum(mp.amt) filter (where mp.part = 'debt'), 0) as debt,
             coalesce(sum(mp.amt) filter (where mp.part = 'oth'), 0) as oth,
             coalesce(sum(mp.amt) filter (where mp.k = 'sales'), 0) as sales,
             coalesce(-sum(mp.amt) filter (where mp.part = 'pl' and mp.intr), 0) as interest
        from cal left join mp on mp.company = cal.company and mp.m = cal.m group by 1, 2, 3, 4),
    op as (
      select co.company,
             coalesce(sum(mp.amt) filter (where mp.part = 'hq'), 0) as hq,
             coalesce(sum(mp.amt) filter (where mp.part = 'pl'), 0) as pl,
             coalesce(sum(mp.amt) filter (where mp.part = 'debt'), 0) as debt,
             coalesce(sum(mp.amt) filter (where mp.part = 'oth'), 0) as oth
        from co left join mp on mp.company = co.company and mp.m is null where co.ready group by 1),
    run as (
      select f.*, o.hq + sum(f.hq) over w as c_hq, o.pl + sum(f.pl) over w as c_pl,
             o.debt + sum(f.debt) over w as c_debt, o.oth + sum(f.oth) over w as c_oth
        from flow f join op o using (company) window w as (partition by f.company order by f.m))
    select jsonb_build_object(
      'from', p_from, 'to', p_to,
      'refreshed_at', (select checked_at from tally_refresh_state where job = 'group_bi'),
      'companies', coalesce((select jsonb_agg(jsonb_build_object(
        'company', co.company, 'first_vdate', co.first_vdate, 'last_vdate', co.last_vdate, 'ready', co.ready,
        'openings', exists (select 1 from tally_ledgers l where l.company = co.company and l.opening is not null),
        'stock0', (select coalesce(round(-sum(l.opening), 2), 0) from tally_ledgers l
                    where l.company = co.company and exists (select 1 from stk s where s.company = l.company and s.name = l.parent)),
        'tree', exists (select 1 from tally_groups g where g.company = co.company),
        -- `found` = the name is still in Tally; a renamed ledger must be noticed, not silently left out
        'rules', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'name', r.name, 'role', r.role, 'found',
                   case r.kind when 'ledger' then exists (select 1 from tally_ledgers l where l.company = r.company and l.name = r.name)
                               else exists (select 1 from tally_groups g where g.company = r.company and g.name = r.name) end)
                   order by r.role, r.name) from tally_roi_rules r where r.company = co.company), '[]'::jsonb),
        'open', (select jsonb_build_object('t', p_from - 1, 'start', p_from <= co.first_vdate,  -- nothing was booked before the range
                   'hq', round(o.hq, 2), 'cum', round(o.pl, 2), 'debt', case when co.has_debt then round(-o.debt, 2) end, 'oth', round(o.oth + o.debt, 2),
                   'stock', (select s.value from tally_stock s where s.company = co.company and s.as_of = p_from - 1))
                   from op o where o.company = co.company),
        'rows', coalesce((select jsonb_agg(jsonb_build_object('m', to_char(r.m, 'YYYY-MM'), 'f', r.f, 't', r.t,
                   'whole', r.f = r.m and r.t = (r.m + interval '1 month - 1 day')::date,
                   'sales', round(r.sales, 2), 'profit', round(r.pl, 2), 'interest', round(r.interest, 2),
                   'hq', round(r.c_hq, 2), 'cum', round(r.c_pl, 2), 'debt', case when co.has_debt then round(-r.c_debt, 2) end, 'oth', round(r.c_oth + r.c_debt, 2),
                   'stock', (select s.value from tally_stock s where s.company = r.company and s.as_of = r.t)) order by r.m)
                   from run r where r.company = co.company), '[]'::jsonb)) order by co.company) from co), '[]'::jsonb))
  );
end $$;
revoke all on function public.group_roi(date, date) from public, anon;
grant execute on function public.group_roi(date, date) to authenticated;
