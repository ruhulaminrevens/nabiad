-- NABIAD v6.290: the Tally Dashboard Overview answers with filters (company, voucher type, dates) within the time limit.
--
-- Why: a filtered Overview (anything other than "all companies, all types, all time") is computed live by tally_overview_compute.
-- Besides the filtered vouchers, that function counted every voucher of every company again (lifetime rows, cancelled, deleted,
-- first and last date) and every ledger, on each call. On the live mirror "All companies + Physical Stock + This month" ended with
-- "canceling statement due to statement timeout" (the API's 8-second limit).
--
-- How:
--   * The lifetime counts do not depend on the filter. A filtered call now takes them from the 10-minute snapshot
--     (tally_snapshot 'overview_all', built by tally_snapshot_refresh from the unfiltered compute), which already holds them per company.
--     Only when that snapshot is missing or older than 30 minutes are they counted live, as before, and then only for the chosen company.
--   * The unfiltered call (the one the snapshot is built from) is unchanged: it still counts everything live.
--   * Two partial indexes (not deleted) let the filtered part read only the vouchers of the chosen dates, or type and dates,
--     instead of the whole table.
--   * Same arguments, same result fields; the app needs no change to use it.
--
-- Safety: read-only for data. Replaces one function body and adds two indexes. No table, row, policy, grant or Bridge change.
-- Building an index reads tally_vouchers once and holds Bridge writes to it for that time (seconds to a minute): run it when the
-- Bridge is quiet. tally_overview_compute stays callable only by the security-definer functions (no grant to app users).
--
-- Apply: owner approval and a manual backup first (select make_backup('manual');), then run in the Supabase SQL Editor. Safe to run twice.
-- Verify afterwards (read-only):
--   select indexname from pg_indexes where tablename = 'tally_vouchers' and indexname like 'tally_vouchers_live_%';   -- 2 rows
--   then in the app: Tally Dashboard → Overview → All companies, Physical Stock, This month → Apply.
-- Rollback:
--   drop index if exists public.tally_vouchers_live_date; drop index if exists public.tally_vouchers_live_type_date;
--   then run only the "create or replace function public.tally_overview_compute" statement from schema_tally_perf_v3.sql.

create index if not exists tally_vouchers_live_date on public.tally_vouchers (vdate) where not deleted;
create index if not exists tally_vouchers_live_type_date on public.tally_vouchers (vtype, vdate) where not deleted;

create or replace function public.tally_overview_compute(p_company text, p_from date, p_to date, p_vtype text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  snap jsonb;   -- lifetime counts per company from the snapshot, for a filtered call
begin
  if p_company is not null or p_from is not null or p_to is not null or p_vtype is not null then
    select t.data -> 'by_company' into snap
      from tally_snapshot t
     where t.key = 'overview_all' and t.refreshed_at > now() - interval '30 minutes' and jsonb_typeof(t.data -> 'by_company') = 'array';
  end if;
  return (
    with s as materialized (
      select company, guid, vdate, vtype, cancelled from tally_vouchers
      where not deleted and (p_company is null or company = p_company) and (p_from is null or vdate >= p_from)
        and (p_to is null or vdate <= p_to) and (p_vtype is null or vtype = p_vtype)),
    life_snap as (
      select x ->> 'company' as company, coalesce((x ->> 'life_rows')::bigint, 0) as life_rows, coalesce((x ->> 'cancelled')::bigint, 0) as cancelled,
             coalesce((x ->> 'deleted')::bigint, 0) as deleted, (x ->> 'first_date')::date as first_date, (x ->> 'last_date')::date as last_date,
             coalesce((x ->> 'ledgers')::bigint, 0) as ledgers
        from jsonb_array_elements(coalesce(snap, '[]'::jsonb)) x
       where p_company is null or x ->> 'company' = p_company),
    life_live as (
      select company, count(*) filter (where not deleted) as life_rows, count(*) filter (where cancelled and not deleted) as cancelled,
             count(*) filter (where deleted) as deleted, min(vdate) filter (where not deleted) as first_date, max(vdate) filter (where not deleted) as last_date
        from tally_vouchers
       where snap is null and (p_company is null or company = p_company)
       group by company),
    led_live as (
      select company, count(*) as ledgers from tally_ledgers
       where snap is null and (p_company is null or company = p_company)
       group by company),
    life as (
      select company, life_rows, cancelled, deleted, first_date, last_date, ledgers from life_snap
      union all
      select l.company, l.life_rows, l.cancelled, l.deleted, l.first_date, l.last_date, coalesce(d.ledgers, 0)
        from life_live l left join led_live d using (company)),
    sc as (select company, count(*) as rows, count(*) filter (where cancelled) as scope_cancelled from s group by company),
    per as (
      select l.company, coalesce(sc.rows, 0) as rows, coalesce(sc.scope_cancelled, 0) as scope_cancelled, l.life_rows, l.ledgers,
             l.cancelled, l.deleted, l.first_date, l.last_date
      from life l left join sc using (company)
      where p_company is null or l.company = p_company)
    select jsonb_build_object(
      'generated_at', now(),
      'scope', jsonb_build_object('rows', (select count(*) from s), 'unique_guids', (select count(distinct guid) from s),
                                  'cancelled', (select count(*) from s where cancelled), 'companies', (select count(*) from per where rows > 0)),
      'by_company', coalesce((select jsonb_agg(to_jsonb(per) order by per.rows desc, per.company) from per), '[]'::jsonb),
      'by_month', coalesce((select jsonb_agg(to_jsonb(x) order by x.m) from (
          select to_char(vdate, 'YYYY-MM') as m, count(*) as n from s group by 1 order by 1 desc limit 36) x), '[]'::jsonb),
      'by_type', coalesce((select jsonb_agg(to_jsonb(x) order by x.n desc) from (
          select coalesce(vtype, '') as vtype, count(*) as n from s group by 1) x), '[]'::jsonb),
      'daily', coalesce((select jsonb_agg(to_jsonb(x) order by x.d) from (
          select vdate as d, count(*) as n from s where vdate >= (select max(vdate) from s) - 29 group by 1) x), '[]'::jsonb),
      'life_from_snapshot', snap is not null)
  );
end $$;
revoke execute on function public.tally_overview_compute(text, date, date, text) from public, anon, authenticated;
