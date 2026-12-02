-- Checks for schema_group_pl.sql on a throw-away database (made-up data only). Runs after group-bi-test.sql.
\set ON_ERROR_STOP 1
\o /dev/null
create schema if not exists tt;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
grant usage on schema tt to authenticated; grant execute on function tt.expect(boolean, text) to authenticated;
create table if not exists tt.p (j jsonb); grant all on tt.p to authenticated;
select public.tally_bi_refresh(true);

set t.role = 'staff'; set role authenticated;
do $$ begin perform public.group_pl('2026-11-01', '2026-11-30'); raise exception 'FAIL: staff could read P&L';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot read P&L'; end $$;
select tt.expect((select count(*) from public.tally_groups) = 0, 'staff sees no Tally groups (RLS)');
do $$ begin insert into public.tally_groups (company, name, parent) values ('Depo', 'X', null); raise exception 'FAIL: staff wrote a group';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot write Tally groups'; end $$;
reset role;
set role anon;
do $$ begin perform public.group_pl('2026-11-01', '2026-11-30'); raise exception 'FAIL: anon could read P&L';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot call P&L'; end $$;
reset role;

-- November, compared with October (no group tree, no stock yet)
set t.role = 'boss'; set role authenticated;
insert into tt.p select public.group_pl('2026-11-01', '2026-11-30', '2026-10-01', '2026-10-31');
reset role;
select tt.expect((select (j->'companies'->0->'cur'->>'sales')::numeric from tt.p) = 600, 'boss reads November sales (cancelled, deleted, Sales Order left out)');
select tt.expect((select (j->'companies'->0->'cmp'->>'sales')::numeric from tt.p) = 1000, 'comparison period (October) returned');
select tt.expect((select (j->'companies'->0->'cur'->>'purchase')::numeric from tt.p) = 600 and (select (j->'companies'->0->'cur'->>'iexp')::numeric from tt.p) = 200, 'purchase and indirect expenses');
select tt.expect((select (j->'companies'->0->'cur'->>'xexp')::numeric from tt.p) = 50 and not (select (j->'companies'->0->>'tree')::boolean from tt.p), 'no group tree: own expense sub-group is approximate (xexp)');
select tt.expect((select j->'companies'->0->'cur'->'dinc' from tt.p) = 'null'::jsonb, 'no Direct Incomes ledger: null, not zero');
select tt.expect((select j->'companies'->0->'cur'->'close_stock' from tt.p) = 'null'::jsonb, 'no stock from the Bridge: stock is null');
select tt.expect((select j->'companies'->0->'cur'->>'cov' from tt.p) = 'full', 'November fully covered');
select tt.expect((select jsonb_array_length(j->'companies'->0->'cur'->'months') from tt.p) = 1, 'one month in the monthly list');

-- coverage: before the first voucher (5-Oct-26) is none, a range that starts before it is partial
set t.role = 'admin'; set role authenticated;
delete from tt.p; insert into tt.p select public.group_pl('2026-01-01', '2026-09-30', '2026-09-01', '2026-11-30');
do $$ begin perform public.group_pl('2026-11-01', '2026-11-30', '2026-10-01', null); raise exception 'FAIL: half comparison accepted';
  exception when invalid_parameter_value then raise notice 'PASS: comparison needs both dates'; end $$;
do $$ begin perform public.group_pl('2026-11-30', '2026-11-01'); raise exception 'FAIL: reversed range accepted';
  exception when invalid_parameter_value then raise notice 'PASS: reversed range refused'; end $$;
reset role;
select tt.expect((select j->'companies'->0->'cur'->>'cov' from tt.p) = 'none' and (select j->'companies'->0->'cur'->'sales' from tt.p) = 'null'::jsonb, 'period before the first voucher: coverage none, figures null');
select tt.expect((select j->'companies'->0->'cmp'->>'cov' from tt.p) = 'partial' and (select (j->'companies'->0->'cmp'->>'sales')::numeric from tt.p) = 1600, 'range starting before the first voucher: partial');

-- the Bridge sends the group tree and month-end stock: own sub-groups land under their primary group
set t.role = 'bridge'; set role authenticated;
insert into public.tally_groups (company, name, parent) values
  ('Depo', 'Indirect Expenses', null), ('Depo', 'Area All Expenses', 'Indirect Expenses'), ('Depo', 'Indirect Incomes', 'Primary'),
  ('Depo', 'Commission Received', 'Indirect Incomes'), ('Depo', 'Sales Accounts', ''), ('Depo', 'Area 1', 'Sundry Debtors'),
  ('Depo', 'Sundry Debtors', 'Current Assets'), ('Depo', 'Current Assets', null);
insert into public.tally_stock (company, as_of, value) values ('Depo', '2026-10-31', 300), ('Depo', '2026-11-30', 450);
reset role;
insert into public.tally_ledgers (company, name, parent) values ('Depo', 'Commission', 'Commission Received');
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values
  ('Depo', 'i1', '2026-11-21', 'Receipt', 70, '[{"ledger":"Cash","amount":-70},{"ledger":"Commission","amount":70}]');
select public.tally_bi_refresh(true);
set t.role = 'boss'; set role authenticated;
delete from tt.p; insert into tt.p select public.group_pl('2026-11-01', '2026-11-30');
reset role;
select tt.expect((select (j->'companies'->0->>'tree')::boolean from tt.p), 'company with a group tree is marked exact');
select tt.expect((select (j->'companies'->0->'cur'->>'iexp')::numeric from tt.p) = 250 and (select j->'companies'->0->'cur'->'xexp' from tt.p) = 'null'::jsonb, 'with the tree, own expense sub-group counts as Indirect Expenses');
select tt.expect((select (j->'companies'->0->'cur'->>'iinc')::numeric from tt.p) = 70, 'income under an own sub-group counts as Indirect Incomes');
select tt.expect((select (j->'companies'->0->'cur'->>'open_stock')::numeric from tt.p) = 300 and (select (j->'companies'->0->'cur'->>'close_stock')::numeric from tt.p) = 450, 'opening stock = previous month end, closing stock = period end');
select tt.expect((select j->'cmp_from' from tt.p) = 'null'::jsonb and (select j->'companies'->0->'cmp' from tt.p) = 'null'::jsonb, 'no comparison asked: cmp is null');
