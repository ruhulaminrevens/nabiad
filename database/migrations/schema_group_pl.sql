-- NABIAD: Profit & Loss for the Group Finance Command Center (Milestone 2, Command Center).
--
-- What it gives: group_pl(from, to, compare_from, compare_to) returns, for each Tally company, a Profit & Loss
-- statement for any month or month range (sales, direct incomes, purchase, direct expenses, indirect incomes,
-- indirect expenses, opening and closing stock), the same for an optional comparison period (previous period,
-- same months last year, or any other range), and the month-by-month figures of both. The Admin and the Boss
-- can read it; nobody else. The app builds the statement, the company side-by-side view and the monthly view
-- from this one call.
--
-- How:
--   * Reads the monthly ledger summary tally_ledger_month from schema_group_bi.sql (apply that first). Same rules:
--     cancelled, deleted and non-accounting vouchers are left out; negative entry amount = debit.
--   * P&L heads follow Tally's primary groups: Sales Accounts, Direct Incomes, Purchase Accounts, Direct Expenses,
--     Indirect Incomes, Indirect Expenses.
--   * New table tally_groups (company, group, parent): once the Bridge sends a company's Tally group tree, every
--     ledger is placed under its primary group by walking the tree, so ledgers under a company's own sub-groups
--     (for example "<area> All Expenses" or "Regular Bank A/C") land in the right head. Until then the company
--     falls back to the immediate-parent rule of group_bi: own expense sub-groups are matched by name and returned
--     separately as xexp ("approximate"), own income or sales sub-groups are not counted.
--   * New table tally_stock (company, as_of, value): closing stock value at a month end, from the Bridge. Gross
--     profit needs opening and closing stock; while it is missing both are null and the app labels the profit
--     "before stock adjustment". Nothing is guessed.
--   * New column tally_ledgers.opening: the ledger's opening balance from the Tally master (negative = debit), for
--     the coming balance views. Filled by the Bridge update; null until then.
--   * Missing data is never shown as zero: a head is null when the company has no ledger of that kind; a period
--     that ends before the company's first mirrored voucher has coverage "none" and all figures null; a period
--     that starts before it has coverage "partial".
--   * Combined figures in the app are the sum of companies. Inter-company sales and purchases are not eliminated
--     yet, so they are not consolidated group figures.
--
-- Safety: read-only for every financial table. Adds two empty tables (Bridge writes, Admin/Boss read, same rules
-- as tally_ledgers), one nullable column and three functions. No change to existing rows, existing functions or
-- the Bridge. The current Bridge ignores the new tables.
--
-- Apply: owner approval, then run in the SQL Editor after schema_group_bi.sql. Safe to apply twice.
-- Verify afterwards (read-only):
--   select count(*) from public.tally_groups; select count(*) from public.tally_stock;  -- 0 until the Bridge update
-- Rollback:
--   drop function public.group_pl(date, date, date, date); drop function public.tally_pl_kind(text, boolean);
--   drop function public.tally_pl_ledger_kinds(); drop table public.tally_stock; drop table public.tally_groups;
--   alter table public.tally_ledgers drop column opening;

create table if not exists public.tally_groups (
  company text not null,
  name text not null,
  parent text,                     -- null or '' or 'Primary' for Tally's primary groups
  synced_at timestamptz not null default now(),
  primary key (company, name)
);
create table if not exists public.tally_stock (
  company text not null,
  as_of date not null,             -- a month end
  value numeric not null,          -- closing stock value at as_of (Tally P&L closing stock)
  synced_at timestamptz not null default now(),
  primary key (company, as_of)
);
alter table public.tally_ledgers add column if not exists opening numeric;

alter table public.tally_groups enable row level security;
alter table public.tally_stock enable row level security;
do $$
declare t text;
begin
  foreach t in array array['tally_groups', 'tally_stock'] loop
    execute format('drop policy if exists %I on public.%I', t || '_r', t);
    execute format('drop policy if exists %I on public.%I', t || '_bi', t);
    execute format('drop policy if exists %I on public.%I', t || '_bu', t);
    execute format('create policy %I on public.%I for select to authenticated using (my_role() in (''admin'',''boss'') or (select is_tally_bridge()))', t || '_r', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select is_tally_bridge()))', t || '_bi', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select is_tally_bridge())) with check ((select is_tally_bridge()))', t || '_bu', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;
-- No delete policy: nobody deletes mirrored data through the API.

-- P&L head of a group name. With the tree (p_tree) the name is the primary group, so only exact names count.
-- Without it the name is the ledger's immediate parent; the company's own expense groups are matched by name (xexp).
create or replace function public.tally_pl_kind(p_group text, p_tree boolean)
returns text language sql immutable set search_path = public as $$
  select case p_group
    when 'Sales Accounts' then 'sales'
    when 'Direct Incomes' then 'dinc'
    when 'Purchase Accounts' then 'purchase'
    when 'Direct Expenses' then 'dexp'
    when 'Indirect Incomes' then 'iinc'
    when 'Indirect Expenses' then 'iexp'
    else case when not p_tree and public.tally_bi_class(p_group) = 'xexp' then 'xexp' else 'other' end end
$$;
revoke all on function public.tally_pl_kind(text, boolean) from public, anon;

-- Every ledger with its P&L head: through the group tree where the Bridge sent one, else by immediate parent.
create or replace function public.tally_pl_ledger_kinds()
returns table (company text, ledger text, k text, tree boolean)
language sql stable security definer set search_path = public as $$
  with recursive tc as (select distinct company from tally_groups),
  gt as (
    select g.company, g.name, g.name as top, 0 as d
      from tally_groups g where coalesce(g.parent, '') in ('', 'Primary')
    union all
    select g.company, g.name, gt.top, gt.d + 1
      from tally_groups g join gt on g.company = gt.company and g.parent = gt.name
     where gt.d < 30 and g.name <> g.parent)
  select l.company, l.name, public.tally_pl_kind(case when tc.company is null then l.parent else coalesce(gt.top, l.parent) end, tc.company is not null),
         tc.company is not null
    from tally_ledgers l
    left join tc on tc.company = l.company
    left join (select distinct on (company, name) company, name, top from gt order by company, name, d) gt
           on gt.company = l.company and gt.name = l.parent
$$;
revoke all on function public.tally_pl_ledger_kinds() from public, anon, authenticated;

-- Profit & Loss by company for a month range, with an optional comparison range. Admin and Boss only.
-- Dates are rounded to whole months: from = first day of its month, to = last day of its month.
create or replace function public.group_pl(p_from date, p_to date, p_cmp_from date default null, p_cmp_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  f1 date := date_trunc('month', p_from)::date;
  t1 date := (date_trunc('month', p_to) + interval '1 month - 1 day')::date;
  f2 date := date_trunc('month', p_cmp_from)::date;
  t2 date := (date_trunc('month', p_cmp_to) + interval '1 month - 1 day')::date;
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
  return (
    with lk as (select * from public.tally_pl_ledger_kinds()),
    has as (
      select company, bool_or(tree) as tree, array_agg(distinct k) as ks from lk group by company),
    per as (select 'cur' as p, f1 as f, t1 as t union all select 'cmp', f2, t2 where f2 is not null),
    cov as (
      select c.company, per.p, per.f, per.t,
             case when c.first_vdate is null or per.t < c.first_vdate or per.f > c.last_vdate then 'none'
                  when per.f < date_trunc('month', c.first_vdate) then 'partial' else 'full' end as cov
        from tally_bi_company c cross join per),
    lm as (
      select per.p, lm.company, lm.m, lk.k, lm.dr, lm.cr
        from per join tally_ledger_month lm on lm.m between per.f and per.t
        join lk on lk.company = lm.company and lk.ledger = lm.ledger
       where lk.k <> 'other'),
    mon as (
      select p, company, jsonb_agg(jsonb_build_object('m', to_char(m, 'YYYY-MM'),
               'sales', s, 'dinc', di, 'purchase', pu, 'dexp', de, 'iinc', ii, 'iexp', ie, 'xexp', xe) order by m) as months
        from (select p, company, m,
                     round(coalesce(sum(cr - dr) filter (where k = 'sales'), 0), 2) as s,
                     round(coalesce(sum(cr - dr) filter (where k = 'dinc'), 0), 2) as di,
                     round(coalesce(sum(dr - cr) filter (where k = 'purchase'), 0), 2) as pu,
                     round(coalesce(sum(dr - cr) filter (where k = 'dexp'), 0), 2) as de,
                     round(coalesce(sum(cr - dr) filter (where k = 'iinc'), 0), 2) as ii,
                     round(coalesce(sum(dr - cr) filter (where k = 'iexp'), 0), 2) as ie,
                     round(coalesce(sum(dr - cr) filter (where k = 'xexp'), 0), 2) as xe
                from lm group by p, company, m) x group by p, company),
    tot as (
      select p, company,
             round(coalesce(sum(cr - dr) filter (where k = 'sales'), 0), 2) as sales,
             round(coalesce(sum(cr - dr) filter (where k = 'dinc'), 0), 2) as dinc,
             round(coalesce(sum(dr - cr) filter (where k = 'purchase'), 0), 2) as purchase,
             round(coalesce(sum(dr - cr) filter (where k = 'dexp'), 0), 2) as dexp,
             round(coalesce(sum(cr - dr) filter (where k = 'iinc'), 0), 2) as iinc,
             round(coalesce(sum(dr - cr) filter (where k = 'iexp'), 0), 2) as iexp,
             round(coalesce(sum(dr - cr) filter (where k = 'xexp'), 0), 2) as xexp
        from lm group by p, company),
    body as (
      select cov.company, cov.p, jsonb_build_object(
               'from', cov.f, 'to', cov.t, 'cov', cov.cov,
               'sales',    case when cov.cov <> 'none' and 'sales'    = any(h.ks) then coalesce(tot.sales, 0) end,
               'dinc',     case when cov.cov <> 'none' and 'dinc'     = any(h.ks) then coalesce(tot.dinc, 0) end,
               'purchase', case when cov.cov <> 'none' and 'purchase' = any(h.ks) then coalesce(tot.purchase, 0) end,
               'dexp',     case when cov.cov <> 'none' and 'dexp'     = any(h.ks) then coalesce(tot.dexp, 0) end,
               'iinc',     case when cov.cov <> 'none' and 'iinc'     = any(h.ks) then coalesce(tot.iinc, 0) end,
               'iexp',     case when cov.cov <> 'none' and 'iexp'     = any(h.ks) then coalesce(tot.iexp, 0) end,
               'xexp',     case when cov.cov <> 'none' and 'xexp'     = any(h.ks) then coalesce(tot.xexp, 0) end,
               'open_stock',  (select s.value from tally_stock s where s.company = cov.company and s.as_of = cov.f - 1),
               'close_stock', (select s.value from tally_stock s where s.company = cov.company and s.as_of = cov.t),
               'months', case when cov.cov <> 'none' then coalesce(mon.months, '[]'::jsonb) else '[]'::jsonb end) as j
        from cov left join has h using (company) left join tot on tot.company = cov.company and tot.p = cov.p
        left join mon on mon.company = cov.company and mon.p = cov.p)
    select jsonb_build_object(
      'from', f1, 'to', t1, 'cmp_from', f2, 'cmp_to', t2,
      'refreshed_at', (select checked_at from tally_refresh_state where job = 'group_bi'),
      'computed_at', (select computed_at from tally_refresh_state where job = 'group_bi'),
      'companies', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'company', c.company, 'first_vdate', c.first_vdate, 'last_vdate', c.last_vdate,
                 'tree', coalesce(h.tree, false),
                 'cur', (select j from body where body.company = c.company and body.p = 'cur'),
                 'cmp', (select j from body where body.company = c.company and body.p = 'cmp')) order by c.company)
          from tally_bi_company c left join has h using (company)), '[]'::jsonb))
  );
end $$;
revoke all on function public.group_pl(date, date, date, date) from public, anon;
grant execute on function public.group_pl(date, date, date, date) to authenticated;
