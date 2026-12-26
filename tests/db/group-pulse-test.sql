-- Checks for schema_group_pulse.sql on a throw-away database (made-up data only). Runs after tally-ledger-balances-test.sql (company 'LB Co').
\set ON_ERROR_STOP 1
\o /dev/null
create table if not exists tt.gp (n text, j jsonb); grant all on tt.gp to authenticated;
create or replace function tt.gpv(p_n text, p_side text, p_key text) returns numeric language sql stable as $$
  select (c->p_side->>p_key)::numeric from tt.gp, jsonb_array_elements(j->'companies') c where n = p_n and c->>'company' = 'LB Co' $$;
insert into public.tally_groups (company, name, parent) values ('LB Co', 'Nabiad Group', 'Sundry Debtors');
insert into public.tally_ledgers (company, name, parent, opening) values
  ('LB Co', 'Sister', 'Nabiad Group', -500), ('LB Co', 'NABIAD Depot', 'Dhaka Parties', -40), ('LB Co', 'Advance Party', 'Dhaka Parties', 30),
  ('LB Co', 'Purchase', 'Purchase Accounts', 0), ('LB Co', 'Rent', 'Indirect Expenses', 0), ('LB Co', 'Discount got', 'Indirect Incomes', 0);
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values
  ('LB Co', 'g1', '2026-12-05', 'Purchase', 60, '[{"ledger":"Purchase","amount":-60},{"ledger":"Cash","amount":60}]'),
  ('LB Co', 'g2', '2026-12-06', 'Payment',  15, '[{"ledger":"Rent","amount":-15},{"ledger":"Cash","amount":15}]'),
  ('LB Co', 'g3', '2026-12-06', 'Journal',   5, '[{"ledger":"Cash","amount":-5},{"ledger":"Discount got","amount":5}]');
select public.tally_bi_refresh(true);

set t.role = 'staff'; set role authenticated;
do $$ begin perform public.group_pulse('2026-12-01', '2026-12-06'); raise exception 'FAIL: staff could read group pulse';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot read group pulse'; end $$;
reset role;
set role anon;
do $$ begin perform public.group_pulse('2026-12-01', '2026-12-06'); raise exception 'FAIL: anon could read group pulse';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot call group pulse'; end $$;
reset role;

set t.role = 'boss'; set role authenticated;
insert into tt.gp select 'week', public.group_pulse('2026-12-01', '2026-12-06', '2026-11-10', '2026-11-16');
insert into tt.gp select 'month', public.group_pulse('2026-11-30', '2026-11-30', '2026-10-31', '2026-10-31');
insert into tt.gp select 'long', public.group_pulse('2026-01-01', '2026-11-30');
insert into tt.gp select 'early', public.group_pulse('2020-01-01', '2020-01-07');
do $$ begin perform public.group_pulse('2026-12-06', '2026-12-01'); raise exception 'FAIL: reversed range accepted';
  exception when invalid_parameter_value then raise notice 'PASS: reversed range refused'; end $$;
do $$ begin perform public.group_pulse('2026-12-01', '2026-12-06', '2026-11-01', null); raise exception 'FAIL: half a comparison accepted';
  exception when invalid_parameter_value then raise notice 'PASS: half a comparison refused'; end $$;
reset role;
select tt.expect(tt.gpv('week', 'cur', 'sales') = 70, 'week sales leave out cancelled and Sales Order vouchers');
select tt.expect(tt.gpv('week', 'cur', 'purchase') = 60 and tt.gpv('week', 'cur', 'expense') = 15 and tt.gpv('week', 'cur', 'income') = 5, 'week purchase, expense and other income');
select tt.expect(tt.gpv('week', 'cmp', 'sales') = 400, 'comparison week sales');
-- Party X: 1000 opening + 300 + 200 - 150 + 400 - 100 + 70 = 1720; Advance Party holds 30 in credit
select tt.expect(tt.gpv('week', 'cur', 'owed') = 1720 and tt.gpv('week', 'cur', 'adv') = 30, 'customers on the last day: opening, finished months and running month; advances apart');
select tt.expect(tt.gpv('week', 'cur', 'own') = 540, 'own companies counted apart from customers');
select tt.expect(tt.gpv('week', 'cur', 'owed_n') = 1, 'number of customers who owe');
select tt.expect(tt.gpv('week', 'cmp', 'owed') = 1750, 'customer balance at the comparison end');
select tt.expect(tt.gpv('month', 'cur', 'owed') = 1750 and tt.gpv('month', 'cmp', 'owed') = 1350, 'balance at month ends');
select tt.expect(tt.gpv('long', 'cur', 'owed') = 1750 and tt.gpv('long', 'cur', 'sales') is null and not (select (j->>'flow')::boolean from tt.gp where n = 'long'), 'long period: balance only, no figures by date');
select tt.expect((select c->'cur'->>'cov' from tt.gp, jsonb_array_elements(j->'companies') c where n = 'early' and c->>'company' = 'LB Co') = 'none' and tt.gpv('early', 'cur', 'owed') is null, 'before the books start: no data, not zero');
