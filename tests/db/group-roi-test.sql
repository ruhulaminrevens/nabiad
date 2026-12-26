-- Checks for schema_group_roi.sql on a throw-away database (made-up data only). Runs after tally-ledger-balances-test.sql.
\set ON_ERROR_STOP 1
\o /dev/null
create schema if not exists tt; grant usage on schema tt to authenticated;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create table if not exists tt.r (j jsonb); grant all on tt.r to authenticated;
create or replace function tt.co() returns jsonb language sql stable as $$ select c from tt.r, jsonb_array_elements(j->'companies') c where c->>'company' = 'ROI Co' $$;
create or replace function tt.row(m text) returns jsonb language sql stable as $$ select x from jsonb_array_elements(tt.co()->'rows') x where x->>'m' = m $$;
-- both sides of the books agree on every row, before stock
create or replace function tt.balanced() returns boolean language sql stable as $$
  select bool_and((x->>'hq')::numeric + (x->>'cum')::numeric + (x->>'oth')::numeric = 0) from jsonb_array_elements(tt.co()->'rows' || jsonb_build_array(tt.co()->'open')) x $$;

insert into public.tally_groups (company, name, parent) values
  ('ROI Co', 'Current Assets', null), ('ROI Co', 'Sundry Debtors', 'Current Assets'), ('ROI Co', 'Shop Debtors', 'Sundry Debtors'),
  ('ROI Co', 'Area X', 'Shop Debtors'), ('ROI Co', 'Import Party', 'Sundry Debtors'), ('ROI Co', 'Capital Account', null),
  ('ROI Co', 'Sales Accounts', null), ('ROI Co', 'Purchase Accounts', null), ('ROI Co', 'Indirect Expenses', null), ('ROI Co', 'Loan Cost', 'Indirect Expenses');
insert into public.tally_ledgers (company, name, parent, opening) values
  ('ROI Co', 'HO', 'Capital Account', 0), ('ROI Co', 'Sister Co', 'Area X', 0), ('ROI Co', 'Party P', 'Area X', 0),
  ('ROI Co', 'Importer', 'Import Party', 0), ('ROI Co', 'Sales', 'Sales Accounts', 0), ('ROI Co', 'Purchase', 'Purchase Accounts', 0),
  ('ROI Co', 'Interest', 'Loan Cost', 0), ('ROI Co', 'Rent', 'Indirect Expenses', 0);
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries, cancelled, deleted) values
  -- September: the head office puts in 10,000 of goods, 3,000 of sales on credit, interest 100
  ('ROI Co', 'b1', '2026-09-01', 'Purchase', 10000, '[{"ledger":"Purchase","amount":-10000},{"ledger":"HO","amount":10000}]', false, false),
  ('ROI Co', 'b2', '2026-09-20', 'Sales', 3000, '[{"ledger":"Party P","amount":-3000},{"ledger":"Sales","amount":3000}]', false, false),
  ('ROI Co', 'b3', '2026-09-30', 'Journal', 100, '[{"ledger":"Interest","amount":-100},{"ledger":"HO","amount":100}]', false, false),
  -- October: 1,000 collected for the head office, 500 to a sister company, advance to an importer, more sales
  ('ROI Co', 'b4', '2026-10-05', 'Receipt', 1000, '[{"ledger":"HO","amount":-1000},{"ledger":"Party P","amount":1000}]', false, false),
  ('ROI Co', 'b5', '2026-10-10', 'Journal', 500, '[{"ledger":"Sister Co","amount":-500},{"ledger":"HO","amount":500}]', false, false),
  ('ROI Co', 'b6', '2026-10-12', 'Payment', 700, '[{"ledger":"Importer","amount":-700},{"ledger":"HO","amount":700}]', false, false),
  ('ROI Co', 'b7', '2026-10-15', 'Sales', 4000, '[{"ledger":"Party P","amount":-4000},{"ledger":"Sales","amount":4000}]', false, false),
  ('ROI Co', 'b8', '2026-10-31', 'Payment', 300, '[{"ledger":"Interest","amount":-200},{"ledger":"Rent","amount":-100},{"ledger":"HO","amount":300}]', false, false),
  ('ROI Co', 'b9', '2026-10-31', 'Sales', 9999, '[{"ledger":"Party P","amount":-9999},{"ledger":"Sales","amount":9999}]', true, false),
  -- November is still open: no stock yet
  ('ROI Co', 'c1', '2026-11-03', 'Sales', 600, '[{"ledger":"Party P","amount":-600},{"ledger":"Sales","amount":600}]', false, false),
  ('ROI Co', 'c2', '2026-11-20', 'Sales', 50, '[{"ledger":"Party P","amount":-50},{"ledger":"Sales","amount":50}]', false, false);
insert into public.tally_stock (company, as_of, value) values ('ROI Co', '2026-09-30', 8000), ('ROI Co', '2026-10-31', 5000);
select public.tally_bi_refresh(true);

-- who may call
set t.role = 'staff'; set role authenticated;
do $$ begin perform public.group_roi('2026-09-01', '2026-10-31'); raise exception 'FAIL: staff could read ROI';
  exception when insufficient_privilege then raise notice 'PASS: staff cannot read ROI'; end $$;
do $$ begin perform 1 from public.tally_roi_rules; raise exception 'FAIL: the list is readable directly';
  exception when insufficient_privilege then raise notice 'PASS: the ledger list is not readable directly'; end $$;
reset role;
set role anon;
do $$ begin perform public.group_roi('2026-09-01', '2026-10-31'); raise exception 'FAIL: anon could read ROI';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot call ROI'; end $$;
reset role;
set t.role = 'boss'; set role authenticated;
do $$ begin perform public.group_roi_set_rule('ROI Co', 'ledger', 'HO', 'group', true); raise exception 'FAIL: boss changed the list';
  exception when insufficient_privilege then raise notice 'PASS: only the Admin changes the list'; end $$;
do $$ begin perform public.group_roi('2026-10-31', '2026-09-01'); raise exception 'FAIL: reversed range accepted';
  exception when invalid_parameter_value then raise notice 'PASS: reversed range refused'; end $$;
insert into tt.r select public.group_roi('2026-09-01', '2026-10-31');
reset role;
select tt.expect(not (tt.co()->>'ready')::boolean and tt.co()->'rows' = '[]'::jsonb and tt.co()->'open' = 'null'::jsonb, 'a company without a confirmed list shows no figure at all');

-- the Admin sets the list
set t.role = 'admin'; set role authenticated;
do $$ begin perform public.group_roi_set_rule('ROI Co', 'ledger', 'H O', 'group', true); raise exception 'FAIL: unknown ledger accepted';
  exception when invalid_parameter_value then raise notice 'PASS: a name that is not in Tally is refused'; end $$;
do $$ begin perform public.group_roi_set_rule('ROI Co', 'ledger', 'HO', 'owner', true); raise exception 'FAIL: unknown role accepted';
  exception when invalid_parameter_value then raise notice 'PASS: unknown role refused'; end $$;
select public.group_roi_set_rule('ROI Co', 'ledger', 'HO', 'group', true), public.group_roi_set_rule('ROI Co', 'ledger', 'HO', 'group', true),
       public.group_roi_set_rule('ROI Co', 'ledger', 'Sister Co', 'group', true), public.group_roi_set_rule('ROI Co', 'group', 'Shop Debtors', 'debtors', true),
       public.group_roi_set_rule('ROI Co', 'group', 'Loan Cost', 'interest', true);
delete from tt.r; insert into tt.r select public.group_roi('2026-09-01', '2026-10-31');
reset role;

-- September: HO 10,100; profit before stock 3,000 - 10,000 - 100 = -7,100; stock 8,000 -> investment 11,000
select tt.expect((tt.row('2026-09')->>'hq')::numeric = 10100 and (tt.row('2026-09')->>'cum')::numeric = -7100 and (tt.row('2026-09')->>'stock')::numeric = 8000, 'September: group money, accumulated profit, stock');
-- October: HO 10,100 - 1,000 + 500 + 700 + 300 = 10,600, sister -500 -> 10,100; cum -7,100 + 3,700 = -3,400
select tt.expect((tt.row('2026-10')->>'hq')::numeric = 10100 and (tt.row('2026-10')->>'cum')::numeric = -3400, 'October: every group ledger netted, sister company included');
select tt.expect((tt.row('2026-10')->>'sales')::numeric = 4000 and (tt.row('2026-10')->>'profit')::numeric = 3700 and (tt.row('2026-10')->>'interest')::numeric = 200, 'October flows: sales (cancelled left out), profit before stock, interest from a tagged group');
select tt.expect((tt.row('2026-10')->>'debt')::numeric = 6000, 'customer dues: the whole sub-tree, without the sister company and the importer');
select tt.expect(tt.balanced(), 'group money + profit = the other side of the books, on every row');
select tt.expect((tt.co()->'open'->>'start')::boolean and (tt.co()->'open'->>'cum')::numeric = 0 and tt.co()->'open'->'stock' = 'null'::jsonb, 'range from the first voucher: books start at zero');
select tt.expect((select bool_and((x->>'whole')::boolean) from jsonb_array_elements(tt.co()->'rows') x) and jsonb_array_length(tt.co()->'rows') = 2, 'two whole months');

-- dates inside a month: 10-Oct to 10-Nov
set t.role = 'boss'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_roi('2026-10-10', '2026-11-10');
reset role;
select tt.expect((tt.co()->'open'->>'hq')::numeric = 9100 and (tt.co()->'open'->>'debt')::numeric = 2000 and (tt.co()->'open'->>'cum')::numeric = -7100 and not (tt.co()->'open'->>'start')::boolean, 'opening on 9-Oct includes the days before the range');
select tt.expect((tt.row('2026-10')->>'sales')::numeric = 4000 and (tt.row('2026-10')->>'hq')::numeric = 10100 and not (tt.row('2026-10')->>'whole')::boolean, 'part month: only its own days, balance unchanged at the month end');
select tt.expect((tt.row('2026-11')->>'sales')::numeric = 600 and (tt.row('2026-11')->>'debt')::numeric = 6600 and tt.row('2026-11')->>'t' = '2026-11-10', 'open month up to 10-Nov: the 20-Nov sale is left out');
select tt.expect(tt.row('2026-11')->'stock' = 'null'::jsonb, 'no stock for a date inside a month: null, not zero');
select tt.expect(tt.balanced(), 'both sides agree for a part-month range too');

-- a voucher that reached the mirror after the last monthly summary: part months read the vouchers, so they are right at once
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values
  ('ROI Co', 'c3', '2026-11-25', 'Sales', 500, '[{"ledger":"Party P","amount":-500},{"ledger":"Sales","amount":500}]'),
  ('ROI Co', 'c4', '2026-11-05', 'Sales', 20, '[{"ledger":"Party P","amount":-20},{"ledger":"Sales","amount":20}]');
set t.role = 'boss'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_roi('2026-11-02', '2026-11-10');
reset role;
select tt.expect((tt.row('2026-11')->>'sales')::numeric = 620 and (tt.row('2026-11')->>'debt')::numeric = 6620 and tt.balanced(), 'both edges in one month, vouchers newer than the summary: sales and dues exact');
delete from public.tally_vouchers where company = 'ROI Co' and guid in ('c3', 'c4');

-- a range before the books: no rows; from before the books into them: rows start with the books
set t.role = 'boss'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_roi('2026-06-01', '2026-09-30');
reset role;
select tt.expect(jsonb_array_length(tt.co()->'rows') = 1 and (tt.co()->'open'->>'start')::boolean, 'months before the first voucher are not shown as zero');

-- a renamed ledger is reported
update public.tally_ledgers set name = 'HO (new)' where company = 'ROI Co' and name = 'HO';
set t.role = 'admin'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_roi('2026-09-01', '2026-10-31');
reset role;
select tt.expect((select not (x->>'found')::boolean from jsonb_array_elements(tt.co()->'rules') x where x->>'name' = 'HO'), 'a listed ledger that is gone from Tally is reported as not found');
select tt.expect(tt.balanced(), 'an unknown ledger moves to the other side, nothing is lost');
update public.tally_ledgers set name = 'HO' where company = 'ROI Co' and name = 'HO (new)';

-- an incomplete opening shows as a difference, never hidden
update public.tally_ledgers set opening = -400 where company = 'ROI Co' and name = 'Party P';
set t.role = 'admin'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_roi('2026-09-01', '2026-10-31');
select public.group_roi_set_rule('Nabiad-ChawkBazar-2026', 'ledger', 'ROI Interest Exp.', 'interest', false);
reset role;
select tt.expect(not tt.balanced() and (tt.row('2026-10')->>'debt')::numeric = 6400, 'one-sided opening balance: the two sides differ by it');
select tt.expect((select count(*) from public.tally_roi_rules where company = 'Nabiad-ChawkBazar-2026') = 4, 'the Admin can remove a line');
update public.tally_ledgers set opening = 0 where company = 'ROI Co' and name = 'Party P';

-- opening stock on a Stock-in-hand ledger is reported; without a customer group dues are null; without a tree nothing is shown
insert into public.tally_groups (company, name, parent) values ('ROI Co', 'Stock-in-Hand', 'Current Assets'), ('ROI Co', 'Godown', 'Stock-in-Hand');
insert into public.tally_ledgers (company, name, parent, opening) values ('ROI Co', 'Goods', 'Godown', -250);
set t.role = 'admin'; set role authenticated;
select public.group_roi_set_rule('ROI Co', 'group', 'Shop Debtors', 'debtors', false);
delete from tt.r; insert into tt.r select public.group_roi('2026-09-01', '2026-10-31');
reset role;
select tt.expect((tt.co()->>'stock0')::numeric = 250 and (tt.co()->>'openings')::boolean, 'opening stock of the whole Stock-in-hand tree');
select tt.expect(tt.row('2026-10')->'debt' = 'null'::jsonb and tt.co()->'open'->'debt' = 'null'::jsonb, 'no customer group in the list: dues are null, not zero');
delete from public.tally_groups where company = 'ROI Co';
set t.role = 'admin'; set role authenticated;
delete from tt.r; insert into tt.r select public.group_roi('2026-09-01', '2026-10-31');
reset role;
select tt.expect(not (tt.co()->>'ready')::boolean and tt.co()->'rows' = '[]'::jsonb, 'no group tree: not set up, no figure');
