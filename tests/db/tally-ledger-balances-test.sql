-- Checks for schema_tally_ledger_balances.sql on a throw-away database (made-up data only). Runs after group-pl-test.sql.
\set ON_ERROR_STOP 1
\o /dev/null
create schema if not exists tt;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create table if not exists tt.lb (j jsonb); grant all on tt.lb to authenticated;

-- own company: opening from the ledger master, movement in Sep, Oct, Nov and Dec (edge months and a whole month inside)
insert into public.tally_groups (company, name, parent) values
  ('LB Co', 'Current Assets', null), ('LB Co', 'Sundry Debtors', 'Current Assets'), ('LB Co', 'Dhaka Parties', 'Sundry Debtors'),
  ('LB Co', 'Sales Accounts', 'Primary'), ('LB Co', 'Cash-in-hand', 'Current Assets');
insert into public.tally_ledgers (company, name, parent, opening) values
  ('LB Co', 'Party X', 'Dhaka Parties', -1000),     -- 1,000 Dr at books beginning
  ('LB Co', 'Sales', 'Sales Accounts', 0), ('LB Co', 'Cash', 'Cash-in-hand', -50), ('LB Co', 'Idle', 'Dhaka Parties', null);
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries, cancelled, deleted) values
  ('LB Co', 'a1', '2026-09-10', 'Sales',   300, '[{"ledger":"Party X","amount":-300},{"ledger":"Sales","amount":300}]', false, false),
  ('LB Co', 'a2', '2026-10-03', 'Sales',   200, '[{"ledger":"Party X","amount":-200},{"ledger":"Sales","amount":200}]', false, false),
  ('LB Co', 'a3', '2026-10-20', 'Receipt', 150, '[{"ledger":"Cash","amount":-150},{"ledger":"Party X","amount":150}]', false, false),
  ('LB Co', 'a4', '2026-11-15', 'Sales',   400, '[{"ledger":"Party X","amount":-400},{"ledger":"Sales","amount":400}]', false, false),
  ('LB Co', 'a5', '2026-12-02', 'Receipt', 100, '[{"ledger":"Cash","amount":-100},{"ledger":"Party X","amount":100}]', false, false),
  ('LB Co', 'a6', '2026-12-04', 'Sales',   999, '[{"ledger":"Party X","amount":-999},{"ledger":"Sales","amount":999}]', true, false),
  ('LB Co', 'a7', '2026-12-05', 'Sales Order', 5000, '[{"ledger":"Party X","amount":-5000},{"ledger":"Sales","amount":5000}]', false, false),
  ('LB Co', 'a8', '2026-12-06', 'Sales',    70, '[{"ledger":"Party X","amount":-70},{"ledger":"Sales","amount":70}]', false, false);
select public.tally_bi_refresh(true);

set t.role = 'staff'; set role authenticated;
do $$ begin perform public.tally_ledger_balances('LB Co', '2026-12-01', '2026-12-06'); raise exception 'FAIL: staff could read ledger balances';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot read ledger balances'; end $$;
reset role;
set role anon;
do $$ begin perform public.tally_ledger_balances(null, null, null); raise exception 'FAIL: anon could call ledger balances';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot call ledger balances'; end $$;
reset role;

-- company list
set t.role = 'boss'; set role authenticated;
insert into tt.lb select public.tally_ledger_balances(null, null, null);
reset role;
select tt.expect((select count(*) from tt.lb, jsonb_array_elements(j->'companies') c where c->>'company' = 'LB Co' and (c->>'ledgers')::int = 4) = 1, 'company list has LB Co with 4 ledgers');

-- month to date (1-6 Dec): opening = master + Sep..Nov movement
set t.role = 'admin'; set role authenticated;
delete from tt.lb; insert into tt.lb select public.tally_ledger_balances('LB Co', '2026-12-01', '2026-12-06');
do $$ begin perform public.tally_ledger_balances('LB Co', '2026-12-06', '2026-12-01'); raise exception 'FAIL: reversed range accepted';
  exception when invalid_parameter_value then raise notice 'PASS: reversed range refused'; end $$;
reset role;
create or replace function tt.r(led text) returns jsonb language sql as $$ select r from tt.lb, jsonb_array_elements(j->'rows') r where r->>'ledger' = led $$;
select tt.expect((tt.r('Party X')->>'opening')::numeric = -1750, 'Party X opening 1-Dec = -1000 -300 -200 +150 -400 = 1,750 Dr');
select tt.expect((tt.r('Party X')->>'dr')::numeric = 70 and (tt.r('Party X')->>'cr')::numeric = 100, 'Dec debit 70 (cancelled and Sales Order left out), credit 100');
select tt.expect((tt.r('Party X')->>'closing')::numeric = -1720 and (tt.r('Party X')->>'n')::int = 2, 'Party X closing 1,720 Dr, 2 lines');
select tt.expect(tt.r('Party X')->>'grp' = 'Current Assets' and tt.r('Party X')->>'parent' = 'Dhaka Parties', 'primary group through the tree, parent kept');
select tt.expect((tt.r('Cash')->>'opening')::numeric = -200 and (tt.r('Cash')->>'closing')::numeric = -300, 'Cash opening 200 Dr, closing 300 Dr');
select tt.expect((tt.r('Idle')->>'closing')::numeric = 0 and (tt.r('Idle')->>'no_master_opening')::boolean, 'ledger without movement or master opening is listed with zero');
select tt.expect((select (j->>'tree')::boolean and (j->>'opening_known')::boolean from tt.lb), 'tree and opening flags');

-- range across months: mid-Oct to 2-Dec uses the edge months from vouchers and November from the month table
set t.role = 'admin'; set role authenticated;
delete from tt.lb; insert into tt.lb select public.tally_ledger_balances('LB Co', '2026-10-15', '2026-12-02');
reset role;
select tt.expect((tt.r('Party X')->>'opening')::numeric = -1500, 'opening 15-Oct = -1000 -300 -200 = 1,500 Dr');
select tt.expect((tt.r('Party X')->>'dr')::numeric = 400 and (tt.r('Party X')->>'cr')::numeric = 250, 'period debit 400 (Nov), credit 150 (Oct) + 100 (Dec)');
select tt.expect((tt.r('Party X')->>'closing')::numeric = -1650, 'closing 2-Dec = 1,650 Dr');
-- the sum of all closings equals the sum of master openings (double entry)
select tt.expect((select sum((r->>'closing')::numeric) from tt.lb, jsonb_array_elements(j->'rows') r) = -1050, 'closings add up to the master openings (-1,050)');

-- one ledger's book agrees with the list
set t.role = 'boss'; set role authenticated;
delete from tt.lb; insert into tt.lb select public.tally_ledger_book('LB Co', 'Party X', '2026-10-15', '2026-12-02');
do $$ begin perform public.tally_ledger_book('LB Co', null, null, null); raise exception 'FAIL: missing ledger accepted';
  exception when invalid_parameter_value then raise notice 'PASS: ledger book needs a ledger'; end $$;
reset role;
select tt.expect((select (j->>'opening')::numeric = -1500 and (j->>'closing')::numeric = -1650 and (j->>'dr')::numeric = 400 and (j->>'cr')::numeric = 250 from tt.lb), 'ledger book: opening, debit, credit, closing match the list');
select tt.expect((select jsonb_array_length(j->'rows') = 3 and j->'rows'->0->>'other' = 'Cash' and j->>'parent' = 'Dhaka Parties' from tt.lb), 'ledger book: 3 lines in date order with the other ledger');
set t.role = 'staff'; set role authenticated;
do $$ begin perform public.tally_ledger_book('LB Co', 'Party X', null, null); raise exception 'FAIL: staff could read a ledger book';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot read a ledger book'; end $$;
reset role;
\o
