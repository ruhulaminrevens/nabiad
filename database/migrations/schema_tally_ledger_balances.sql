-- NABIAD: Tally ledger balances for the Parties page (v6.238).
--
-- What it gives (two read-only functions, Admin and Boss only):
--   tally_ledger_balances(company, from, to) returns, for one Tally company, every ledger with its
-- group (immediate parent), its primary group, the opening balance on `from`, the debit and credit inside
-- from..to, the closing balance on `to` and the number of voucher lines, like Tally's Group Summary.
-- Called with company = null it returns the list of Tally companies (ledger count, first and last voucher date,
-- last sync) so the page can offer a company picker.
--   tally_ledger_book(company, ledger, from, to): one ledger's opening on `from`, its voucher lines in from..to
-- (date, type, number, narration, other ledgers, amount; at most 3,000 lines, totals cover all) and its closing,
-- for the ledger window. tally_ledger_statement (schema_tally_explorer_ledger.sql) stays as it is (Admin only,
-- no opening).
--
-- How:
--   * Opening on `from` = the ledger master's opening balance (tally_ledgers.opening, from the Bridge, negative =
--     debit) + every mirrored movement dated before `from`. Closing = opening + movement in from..to. This is
--     right when the mirror holds the company's vouchers from its books-beginning date, which is how the Bridge
--     syncs (it reads the whole Day Book). first_vdate is returned so the app can show where the mirror starts.
--   * Whole months come from tally_ledger_month (schema_group_bi.sql), the two edge months from tally_vouchers,
--     so a long range stays fast. Same rules as group_bi: cancelled, deleted and non-accounting vouchers
--     (orders, stock journals, memorandum ...) are left out; negative entry amount = debit.
--   * The primary group walks tally_groups (schema_group_pl.sql); without a tree it falls back to the parent.
--
-- Safety: read-only. Two functions; no table, row, policy or Bridge change.
-- Apply: owner approval, then run in the Supabase SQL Editor after schema_group_pl.sql. Safe to run twice.
-- Verify afterwards (read-only, as an Admin in the app: Parties page; or in the SQL Editor):
--   select proname, prosecdef from pg_proc where proname in ('tally_ledger_balances', 'tally_ledger_book');
-- Rollback:
--   drop function public.tally_ledger_book(text, text, date, date); drop function public.tally_ledger_balances(text, date, date);

create or replace function public.tally_ledger_balances(p_company text default null, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t date := coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date);
  f date := coalesce(p_from, date_trunc('month', coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date))::date);
  fm date;
  tm date;
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then
    raise exception 'admin or boss only' using errcode = '42501';
  end if;
  if f > t or t - f > 1900 then
    raise exception 'bad date range' using errcode = '22023';
  end if;
  fm := date_trunc('month', f)::date;
  tm := date_trunc('month', t)::date;

  if p_company is null then
    return jsonb_build_object('companies', coalesce((
      select jsonb_agg(jsonb_build_object('company', l.company, 'ledgers', l.n, 'first_vdate', b.first_vdate,
                                          'last_vdate', b.last_vdate, 'synced_at', b.last_synced_at) order by l.company)
        from (select company, count(*) as n from tally_ledgers group by company) l
        left join tally_bi_company b on b.company = l.company), '[]'::jsonb));
  end if;

  return (
    with recursive
    gt as (
      select g.name, g.name as top, 0 as d
        from tally_groups g where g.company = p_company and coalesce(g.parent, '') in ('', 'Primary')
      union all
      select g.name, gt.top, gt.d + 1
        from tally_groups g join gt on g.parent = gt.name
       where g.company = p_company and gt.d < 30 and g.name <> g.parent),
    tops as (select distinct on (name) name, top from gt order by name, d),
    -- lines of the edge months only (month of `from` up to `from`, and the period part of both edge months)
    raw as (
      select x->>'ledger' as ledger, v.vdate, (x->>'amount')::numeric as amt
        from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) x
       where v.company = p_company and v.vdate >= fm and v.vdate <= t
         and (v.vdate < (fm + interval '1 month')::date or v.vdate >= tm)
         and not v.deleted and not v.cancelled and jsonb_typeof(v.entries) = 'array'
         and not public.tally_bi_non_accounting(v.vtype)
         and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'),
    mv as (
      -- before `from`: whole months before fm, plus the days of fm before `from`
      select ledger, sum(cr - dr) as pre, 0::numeric as dr, 0::numeric as cr, 0 as n
        from tally_ledger_month where company = p_company and m < fm group by ledger
      union all
      select ledger, sum(amt) filter (where vdate < f),
             coalesce(sum(-amt) filter (where vdate >= f and amt < 0), 0),
             coalesce(sum(amt) filter (where vdate >= f and amt > 0), 0),
             (count(*) filter (where vdate >= f))::int
        from raw group by ledger
      union all
      -- whole months strictly inside the period
      select ledger, 0, sum(dr), sum(cr), sum(n)::int
        from tally_ledger_month where company = p_company and m > fm and m < tm group by ledger),
    agg as (
      select ledger, coalesce(sum(pre), 0) as pre, sum(dr) as dr, sum(cr) as cr, sum(n)::int as n from mv group by ledger),
    led as (
      select coalesce(l.name, a.ledger) as ledger, l.parent, coalesce(tp.top, l.parent) as grp, l.opening as master_opening,
             coalesce(l.opening, 0) + coalesce(a.pre, 0) as opening,
             coalesce(a.dr, 0) as dr, coalesce(a.cr, 0) as cr, coalesce(a.n, 0) as n,
             l.name is null as unknown
        from (select * from tally_ledgers where company = p_company) l
        full join agg a on a.ledger = l.name
        left join tops tp on tp.name = l.parent)
    select jsonb_build_object(
      'company', p_company, 'from', f, 'to', t,
      'first_vdate', (select first_vdate from tally_bi_company where company = p_company),
      'last_vdate', (select last_vdate from tally_bi_company where company = p_company),
      'synced_at', (select last_synced_at from tally_bi_company where company = p_company),
      'month_built_at', (select computed_at from tally_refresh_state where job = 'group_bi'),
      'tree', exists (select 1 from tally_groups where company = p_company),
      'opening_known', exists (select 1 from tally_ledgers where company = p_company and opening is not null),
      'rows', coalesce((select jsonb_agg(jsonb_build_object(
          'ledger', ledger, 'parent', parent, 'grp', grp, 'opening', round(opening, 2), 'dr', round(dr, 2), 'cr', round(cr, 2),
          'closing', round(opening + cr - dr, 2), 'n', n, 'unknown', unknown, 'no_master_opening', master_opening is null)
          order by grp nulls last, parent nulls last, ledger) from led), '[]'::jsonb))
  );
end $$;
revoke all on function public.tally_ledger_balances(text, date, date) from public, anon;
grant execute on function public.tally_ledger_balances(text, date, date) to authenticated;

-- One ledger: opening on `from`, lines in from..to (max 3,000 returned; totals cover all), closing on `to`.
create or replace function public.tally_ledger_book(p_company text, p_ledger text, p_from date default null, p_to date default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t date := coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date);
  f date := coalesce(p_from, date_trunc('month', coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date))::date);
  fm date;
  op numeric;
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then
    raise exception 'admin or boss only' using errcode = '42501';
  end if;
  if p_company is null or p_ledger is null then
    raise exception 'company and ledger are required' using errcode = '22023';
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
revoke all on function public.tally_ledger_book(text, text, date, date) from public, anon;
grant execute on function public.tally_ledger_book(text, text, date, date) to authenticated;
