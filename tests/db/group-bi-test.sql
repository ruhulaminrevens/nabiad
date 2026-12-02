-- Checks for schema_group_bi.sql on a throw-away database (made-up data only).
\set ON_ERROR_STOP 1
\o /dev/null
create schema if not exists tt;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
grant usage on schema tt to authenticated; grant execute on function tt.expect(boolean, text) to authenticated;
create table tt.r (j jsonb); grant all on tt.r to authenticated;

-- staff and anon cannot read; admin and boss can
set t.role = 'staff'; set role authenticated;
do $$ begin perform public.group_bi('2026-11-01', '2026-11-30'); raise exception 'FAIL: staff could read group BI';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot read group BI'; end $$;
do $$ begin perform count(*) from public.tally_ledger_month; raise exception 'FAIL: summary table readable';
  exception when insufficient_privilege then raise notice 'PASS: summary table has no API access'; end $$;
do $$ begin perform public.tally_bi_refresh(true); raise exception 'FAIL: staff could run the refresh';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot run the refresh'; end $$;
reset role;
set role anon;
do $$ begin perform public.group_bi('2026-11-01', '2026-11-30'); raise exception 'FAIL: anon could read group BI';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot call group BI'; end $$;
reset role;

set t.role = 'boss'; set role authenticated;
insert into tt.r select public.group_bi('2026-11-01', '2026-11-30');
reset role;
select tt.expect((select j->'companies'->0->>'company' from tt.r) = 'Depo', 'boss can read group BI');
select tt.expect((select (j->'companies'->0->>'sales')::numeric from tt.r) = 500, 'November sales leave out cancelled, deleted, Sales Order and October vouchers');
select tt.expect((select j->'companies'->0->'bank_in' from tt.r) = 'null'::jsonb, 'no bank ledger in the mirror: bank is null (not available), not zero');
select tt.expect((select (j->'companies'->0->>'last_ok_sync')::timestamptz from tt.r) = '2026-11-30 18:01+00'
             and (select (j->'companies'->0->>'last_run_ok')::boolean from tt.r) = false, 'last successful sync and last run state are separate');
select tt.expect((select j->'companies'->0->>'first_vdate' from tt.r) = '2026-10-05', 'coverage start (first voucher date) returned');
select tt.expect((select (j->'companies'->0->>'purchase')::numeric from tt.r) = 600, 'purchase is debit minus credit');
select tt.expect((select (j->'companies'->0->>'iexp')::numeric from tt.r) = 200, 'Indirect Expenses counted');
select tt.expect((select (j->'companies'->0->>'xexp')::numeric from tt.r) = 50, 'own expense sub-group counted separately as approximate');
select tt.expect((select (j->'companies'->0->>'expense')::numeric from tt.r) = 250, '(ASSET) group is not an expense');
select tt.expect((select (j->'companies'->0->>'cash_in')::numeric from tt.r) = 400 and (select (j->'companies'->0->>'cash_out')::numeric from tt.r) = 280, 'cash in is debit, cash out is credit');
select tt.expect((select j->'companies'->0->'top_exp'->0->>'head' from tt.r) = 'Salary'
             and (select (j->'companies'->0->'top_exp'->1->>'approx')::boolean from tt.r), 'expense heads: ledger for primary groups, group name marked approximate for own groups');
select tt.expect((select jsonb_array_length(j->'companies'->0->'months') from tt.r) = 1, 'one month in range');

set t.role = 'admin'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_bi('2026-10-01', '2026-11-30');
do $$ begin perform public.group_bi('2026-11-30', '2026-11-01'); raise exception 'FAIL: reversed range accepted';
  exception when invalid_parameter_value then raise notice 'PASS: reversed range refused'; end $$;
do $$ begin perform public.group_bi('2020-01-01', '2026-11-30'); raise exception 'FAIL: huge range accepted';
  exception when invalid_parameter_value then raise notice 'PASS: range over about two years refused'; end $$;
reset role;
select tt.expect((select (j->'companies'->0->>'sales')::numeric from tt.r) = 1500, 'admin can read two months');

-- unchanged Tally data: the refresh skips; a new voucher: it rebuilds
select public.tally_bi_refresh();
select tt.expect((select skipped from public.tally_refresh_state where job = 'group_bi') >= 1, 'refresh skips when Tally data did not change');
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values
  ('Depo', 's5', '2026-11-20', 'Sales', 100, '[{"ledger":"Party A","amount":-100},{"ledger":"Sales","amount":100}]');
select public.tally_bi_refresh();
set t.role = 'admin'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_bi('2026-11-01', '2026-11-30');
reset role;
select tt.expect((select (j->'companies'->0->>'sales')::numeric from tt.r) = 600, 'refresh rebuilds after a Tally change');
