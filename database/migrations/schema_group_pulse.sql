-- NABIAD: day and week figures and customer balance for the Boss page (v6.285).
--
-- What it gives: group_pulse(from, to, compare_from, compare_to) returns, for each Tally company and for the chosen
-- and the comparison period: sales, purchase, expense (direct + indirect) and other income for exactly those dates,
-- and the customer balance (Sundry Debtors) on the last day of each period.
--   * Figures by date need the vouchers, so they are given only for a period of at most 45 days (flow = true).
--     Longer periods return the customer balance only; the page takes months, quarters and years from group_pl().
--   * owed = customers (Sundry Debtors and every group under it) with a debit balance; adv = customers with a credit
--     balance (paid ahead or not matched), as a positive number; owed_n = customers who owe 1 taka or more. The
--     group's own companies are left out of all three; own = their net balance.
--     Own company = ledger under 'Nabiad Group', a name starting with Nabiad or N. Zaman, or a name starting like a
--     synced company's name (first 10 letters or digits). A customer with such a name would be left out.
--   * Same rules as group_bi and group_pl: cancelled, deleted and non-accounting vouchers are left out; a negative
--     entry amount is a debit. Finished months come from tally_ledger_month, the running month from tally_vouchers.
--
-- Safety: read-only. One function; no table, row, policy or Bridge change. Admin and Boss only.
-- Apply: owner approval, manual backup, then run in the Supabase SQL Editor after schema_group_pl.sql. Safe to run twice.
-- Verify afterwards (read-only):
--   select proname, prosecdef from pg_proc where proname = 'group_pulse';
-- Rollback:
--   drop function public.group_pulse(date, date, date, date);

create or replace function public.group_pulse(p_from date, p_to date, p_cmp_from date default null, p_cmp_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_flow boolean;
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then
    raise exception 'admin or boss only' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 800 then
    raise exception 'bad date range' using errcode = '22023';
  end if;
  if (p_cmp_from is null) <> (p_cmp_to is null) or (p_cmp_from is not null and (p_cmp_from > p_cmp_to or p_cmp_to - p_cmp_from > 800)) then
    raise exception 'bad comparison range' using errcode = '22023';
  end if;
  v_flow := p_to - p_from <= 45 and (p_cmp_from is null or p_cmp_to - p_cmp_from <= 45);
  return (
    with recursive per as (
      select 'cur' as p, p_from as f, p_to as t, date_trunc('month', p_to + 1)::date as tm
      union all select 'cmp', p_cmp_from, p_cmp_to, date_trunc('month', p_cmp_to + 1)::date where p_cmp_from is not null),
    dg as (   -- Sundry Debtors and every group under it
      select g.company, g.name, 0 as d from tally_groups g where g.name = 'Sundry Debtors'
      union all
      select g.company, g.name, dg.d + 1 from tally_groups g join dg on g.company = dg.company and g.parent = dg.name
       where dg.d < 30 and g.name <> g.parent),
    own as (select distinct left(regexp_replace(lower(company), '[^a-z0-9]', '', 'g'), 10) as k from tally_bi_company),
    deb as (
      select l.company, l.name, coalesce(l.opening, 0) as opening,
             l.parent is not distinct from 'Nabiad Group' or q.n like 'nabiad%' or q.n like 'nzaman%'
               or exists (select 1 from own where length(own.k) >= 8 and starts_with(q.n, own.k)) as own
        from tally_ledgers l cross join lateral (select regexp_replace(lower(l.name), '[^a-z0-9]', '', 'g') as n) q
       where l.parent = 'Sundry Debtors' or exists (select 1 from dg where dg.company = l.company and dg.name = l.parent)),
    lk as materialized (select * from public.tally_pl_ledger_kinds() where v_flow and k <> 'other'),
    -- every voucher line needed: the dates of a short period, and the days of its last month up to its last day
    raw as materialized (
      select per.p, v.company, v.vdate, x->>'ledger' as ledger, (x->>'amount')::numeric as amt
        from per cross join tally_bi_company c join tally_vouchers v on v.company = c.company and v.vdate <= per.t and v.vdate >= case when v_flow then least(per.f, per.tm) else per.tm end
        cross join lateral jsonb_array_elements(v.entries) x
       where not v.deleted and not v.cancelled and jsonb_typeof(v.entries) = 'array'
         and not public.tally_bi_non_accounting(v.vtype)
         and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'),
    flow as (
      select raw.p, raw.company,
             round(coalesce(sum(amt) filter (where k = 'sales'), 0), 2) as sales,
             round(coalesce(sum(-amt) filter (where k = 'purchase'), 0), 2) as purchase,
             round(coalesce(sum(-amt) filter (where k in ('dexp', 'iexp', 'xexp')), 0), 2) as expense,
             round(coalesce(sum(amt) filter (where k in ('dinc', 'iinc')), 0), 2) as income
        from raw join per on per.p = raw.p and raw.vdate >= per.f
        join lk on lk.company = raw.company and lk.ledger = raw.ledger
       group by raw.p, raw.company),
    mv as (
      select per.p, lm.company, lm.ledger, sum(lm.dr - lm.cr) as x
        from per join tally_ledger_month lm on lm.m < per.tm join deb on deb.company = lm.company and deb.name = lm.ledger
       group by 1, 2, 3
      union all
      select raw.p, raw.company, raw.ledger, sum(-raw.amt)
        from raw join per on per.p = raw.p and raw.vdate >= per.tm join deb on deb.company = raw.company and deb.name = raw.ledger
       group by 1, 2, 3),
    mvs as (select p, company, ledger, sum(x) as x from mv group by 1, 2, 3),
    bal as (
      select per.p, deb.company, deb.own, coalesce(mvs.x, 0) - deb.opening as b
        from per cross join deb left join mvs on mvs.p = per.p and mvs.company = deb.company and mvs.ledger = deb.name),
    due as (
      select p, company, round(coalesce(sum(b) filter (where not own and b > 0), 0), 2) as owed,
             round(coalesce(sum(-b) filter (where not own and b < 0), 0), 2) as adv,
             round(coalesce(sum(b) filter (where own), 0), 2) as own,
             count(*) filter (where not own and b >= 1) as owed_n
        from bal group by p, company),
    body as (
      select c.company, per.p, jsonb_build_object('from', per.f, 'to', per.t,
               'cov', case when c.first_vdate is null or per.t < c.first_vdate then 'none' when per.f < c.first_vdate then 'partial' else 'full' end)
             || case when per.t < c.first_vdate or c.first_vdate is null then '{}'::jsonb else
                  jsonb_build_object('owed', coalesce(due.owed, 0), 'adv', coalesce(due.adv, 0), 'own', coalesce(due.own, 0), 'owed_n', coalesce(due.owed_n, 0))
                  || case when v_flow then jsonb_build_object('sales', coalesce(flow.sales, 0), 'purchase', coalesce(flow.purchase, 0),
                       'expense', coalesce(flow.expense, 0), 'income', coalesce(flow.income, 0)) else '{}'::jsonb end end as j
        from tally_bi_company c cross join per
        left join flow on flow.company = c.company and flow.p = per.p
        left join due on due.company = c.company and due.p = per.p)
    select jsonb_build_object('from', p_from, 'to', p_to, 'cmp_from', p_cmp_from, 'cmp_to', p_cmp_to, 'flow', v_flow,
      'refreshed_at', (select checked_at from tally_refresh_state where job = 'group_bi'),
      'companies', coalesce((
        select jsonb_agg(jsonb_build_object('company', c.company, 'first_vdate', c.first_vdate, 'last_vdate', c.last_vdate,
                 'cur', (select j from body where body.company = c.company and body.p = 'cur'),
                 'cmp', (select j from body where body.company = c.company and body.p = 'cmp')) order by c.company)
          from tally_bi_company c), '[]'::jsonb))
  );
end $$;
revoke all on function public.group_pulse(date, date, date, date) from public, anon;
grant execute on function public.group_pulse(date, date, date, date) to authenticated;
