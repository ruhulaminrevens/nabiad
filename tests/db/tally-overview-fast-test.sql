-- Checks for schema_tally_overview_fast.sql on a throw-away database (made-up vouchers, no project data).
-- The old body (schema_tally_perf_v3.sql) is kept under another name so both answers can be compared on the same data.
\set ON_ERROR_STOP 1
\o /dev/null

create schema if not exists tt;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;

truncate public.tally_vouchers, public.tally_ledgers, public.tally_snapshot;
insert into public.tally_vouchers (company, guid, vdate, vtype, cancelled, deleted)
select c, c || g, date '2026-01-01' + (g % 360), (array['Sales', 'Purchase', 'Physical Stock', 'Journal'])[1 + g % 4], g % 37 = 0, g % 53 = 0
  from unnest(array['A', 'B', 'C']) c, generate_series(1, 400) g;
insert into public.tally_ledgers select c, c || '-L' || n from unnest(array['A', 'B', 'C']) c, generate_series(1, 7) n;

-- the previous body, word for word, under another name
create or replace function tt.old_compute(p_company text, p_from date, p_to date, p_vtype text)
returns jsonb language plpgsql stable set search_path = public as $$
begin
  return (
    with s as materialized (
      select company, guid, vdate, vtype, cancelled from tally_vouchers
      where not deleted and (p_company is null or company = p_company) and (p_from is null or vdate >= p_from)
        and (p_to is null or vdate <= p_to) and (p_vtype is null or vtype = p_vtype)),
    life as (
      select company, count(*) filter (where not deleted) as life_rows, count(*) filter (where cancelled and not deleted) as cancelled,
             count(*) filter (where deleted) as deleted, min(vdate) filter (where not deleted) as first_date, max(vdate) filter (where not deleted) as last_date
      from tally_vouchers group by company),
    led as (select company, count(*) as ledgers from tally_ledgers group by company),
    sc as (select company, count(*) as rows, count(*) filter (where cancelled) as scope_cancelled from s group by company),
    per as (
      select l.company, coalesce(sc.rows, 0) as rows, coalesce(sc.scope_cancelled, 0) as scope_cancelled, l.life_rows, coalesce(led.ledgers, 0) as ledgers,
             l.cancelled, l.deleted, l.first_date, l.last_date
      from life l left join sc using (company) left join led using (company)
      where p_company is null or l.company = p_company)
    select jsonb_build_object(
      'scope', jsonb_build_object('rows', (select count(*) from s), 'unique_guids', (select count(distinct guid) from s),
                                  'cancelled', (select count(*) from s where cancelled), 'companies', (select count(*) from per where rows > 0)),
      'by_company', coalesce((select jsonb_agg(to_jsonb(per) order by per.rows desc, per.company) from per), '[]'::jsonb),
      'by_month', coalesce((select jsonb_agg(to_jsonb(x) order by x.m) from (
          select to_char(vdate, 'YYYY-MM') as m, count(*) as n from s group by 1 order by 1 desc limit 36) x), '[]'::jsonb),
      'by_type', coalesce((select jsonb_agg(to_jsonb(x) order by x.n desc) from (
          select coalesce(vtype, '') as vtype, count(*) as n from s group by 1) x), '[]'::jsonb),
      'daily', coalesce((select jsonb_agg(to_jsonb(x) order by x.d) from (
          select vdate as d, count(*) as n from s where vdate >= (select max(vdate) from s) - 29 group by 1) x), '[]'::jsonb))
  );
end $$;
create or replace function tt.same(a jsonb, b jsonb) returns boolean language sql as $$ select (a - 'generated_at' - 'life_from_snapshot') = (b - 'generated_at' - 'life_from_snapshot') $$;

-- 1. no snapshot: every filter gives the old answer, counted live
select tt.expect(tt.same(public.tally_overview_compute(null, null, null, null), tt.old_compute(null, null, null, null)), 'unfiltered: same answer as before');
select tt.expect(not (public.tally_overview_compute(null, '2026-12-01', '2026-12-26', 'Physical Stock') ->> 'life_from_snapshot')::boolean, 'no snapshot: lifetime counts are counted live');
select tt.expect(tt.same(public.tally_overview_compute(null, '2026-12-01', '2026-12-26', 'Physical Stock'), tt.old_compute(null, '2026-12-01', '2026-12-26', 'Physical Stock')), 'all companies, one type, one month: same answer as before');
select tt.expect(tt.same(public.tally_overview_compute('B', null, null, 'Sales'), tt.old_compute('B', null, null, 'Sales')), 'one company, one type: same answer as before');
select tt.expect(tt.same(public.tally_overview_compute('B', '2026-03-01', '2026-03-31', null), tt.old_compute('B', '2026-03-01', '2026-03-31', null)), 'one company, one month: same answer as before');

-- 2. a fresh snapshot: filtered calls take the lifetime counts from it and still give the same answer
insert into public.tally_snapshot (key, data, refreshed_at) values ('overview_all', public.tally_overview_compute(null, null, null, null), now());
select tt.expect((public.tally_overview_compute(null, '2026-12-01', '2026-12-26', 'Physical Stock') ->> 'life_from_snapshot')::boolean, 'fresh snapshot: lifetime counts come from it');
select tt.expect(tt.same(public.tally_overview_compute(null, '2026-12-01', '2026-12-26', 'Physical Stock'), tt.old_compute(null, '2026-12-01', '2026-12-26', 'Physical Stock')), 'from the snapshot: all companies, one type, one month unchanged');
select tt.expect(tt.same(public.tally_overview_compute('C', null, null, 'Journal'), tt.old_compute('C', null, null, 'Journal')), 'from the snapshot: one company, one type unchanged');
select tt.expect(tt.same(public.tally_overview_compute('A', '2026-02-01', '2026-02-28', null), tt.old_compute('A', '2026-02-01', '2026-02-28', null)), 'from the snapshot: one company, one month unchanged');
select tt.expect(not (public.tally_overview_compute(null, null, null, null) ->> 'life_from_snapshot')::boolean, 'the unfiltered call (snapshot source) always counts live');

-- 3. an old snapshot is not used
update public.tally_snapshot set refreshed_at = now() - interval '31 minutes' where key = 'overview_all';
select tt.expect(not (public.tally_overview_compute(null, '2026-12-01', '2026-12-26', null) ->> 'life_from_snapshot')::boolean, 'snapshot older than 30 minutes: counted live');

-- 4. indexes exist and app users cannot call the compute function
select tt.expect((select count(*) from pg_indexes where tablename = 'tally_vouchers' and indexname in ('tally_vouchers_live_date', 'tally_vouchers_live_type_date')) = 2, 'both partial indexes exist');
select tt.expect(not has_function_privilege('authenticated', 'public.tally_overview_compute(text, date, date, text)', 'execute'), 'app users cannot run the compute function');

drop schema tt cascade;
