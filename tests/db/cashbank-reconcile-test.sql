-- Checks schema_cashbank_reconcile.sql on a throw-away database (see tests/db/run.sh).
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.api(r text) returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', '00000000-0000-0000-0000-0000000000a1', false),
         set_config('request.jwt.claims', '{"role":"authenticated"}', false) $$;
create function pg_temp.sys() returns void language sql as $$
  select set_config('t.role', '', false), set_config('t.uid', '', false), set_config('request.jwt.claims', '', false) $$;
create function pg_temp.raises(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

insert into profiles values ('00000000-0000-0000-0000-0000000000a1', 'Admin One', 'admin');
insert into accounts values ('BK-1', true), ('BK-2', true), ('BK-3', false), ('BK-4', true);
insert into tally_ledgers values ('Nabiad-Cash & Bank', 'Bank One', 'Regular Bank A/C'), ('Nabiad-Cash & Bank', 'Bank Two', 'Regular Bank A/C'),
  ('Nabiad-Cash & Bank', 'Bank Three', 'Regular Bank A/C'), ('Nabiad-Cash & Bank', 'Cash', 'Cash-in-hand');
-- saved closings to 2026-11-12; BK-4 unmapped
insert into balances(date, code, total) values ('2026-11-08', 'BK-1', 800), ('2026-11-11', 'BK-1', 1000), ('2026-11-12', 'BK-1', 1500), ('2026-11-11', 'BK-2', 200),
  ('2026-11-12', 'BK-2', 200), ('2026-11-12', 'BK-3', 50), ('2026-11-12', 'BK-4', 70);
-- Tally: bank movement (negative entry amount = debit = money in)
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, entries, counter_company) values
 ('Nabiad-Cash & Bank', 'b0', '2026-11-10', 'Receipt', '9', 200, '[{"ledger":"Bank One","amount":-200},{"ledger":"Party","amount":200}]', null),
 ('Nabiad-Cash & Bank', 'b1', '2026-11-12', 'Receipt', '10', 500, '[{"ledger":"Bank One","amount":-500},{"ledger":"Party","amount":500}]', null),
 ('Nabiad-Cash & Bank', 'b2', '2026-11-12', 'Payment', '11', 30, '[{"ledger":"Bank Two","amount":30},{"ledger":"Charge","amount":-30}]', null),
 ('Nabiad-Cash & Bank', 'b3', '2026-11-14', 'Receipt', '12', 300, '[{"ledger":"Bank One","amount":-300},{"ledger":"Party","amount":300}]', null),
 ('Nabiad-Cash & Bank', 'b4', '2026-11-15', 'Payment', '13', 100, '[{"ledger":"Bank One","amount":100},{"ledger":"Supplier","amount":-100}]', null),
 ('Nabiad-Cash & Bank', 'b5', '2026-11-15', 'Payment', '14', 999, '[{"ledger":"Bank One","amount":999},{"ledger":"X","amount":-999}]', null);
update tally_vouchers set cancelled = true where guid = 'b5';

select pg_temp.sys();
\i database/migrations/schema_cashbank_reconcile.sql
\i database/migrations/schema_cashbank_reconcile.sql
\o /dev/null
insert into bank_tally_map(code, ledger) values ('BK-1', 'Bank One'), ('BK-2', 'Bank Two'), ('BK-3', 'Bank Three');

select pg_temp.api('staff');
select pg_temp.check(pg_temp.raises($$select * from bank_tally_daily('2026-11-01', '2026-11-30')$$), 'staff cannot read the bank comparison');
select pg_temp.check(pg_temp.raises($$select bank_tally_fill_drafts('2026-11-13', '2026-11-30', true)$$), 'staff cannot fill drafts');
select pg_temp.check(pg_temp.raises($$select cash_tally_sync_from_mirror('2026-11-13', '2026-11-30', false)$$), 'staff cannot sync cash');
select pg_temp.api('boss');
select pg_temp.check((select diff from bank_tally_daily('2026-11-01', '2026-11-30') where code = 'BK-1' and d = '2026-11-12') = 0, 'BK-1 12.11 app movement = Tally');
select pg_temp.check((select tally_mv || '/' || diff || '/' || prev_date from bank_tally_daily('2026-11-01', '2026-11-30') where code = 'BK-1' and d = '2026-11-11') = '200.00/0.00/2026-11-08', 'Tally days between two closings go to the later closing');
select pg_temp.check((select diff from bank_tally_daily('2026-11-01', '2026-11-30') where code = 'BK-2' and d = '2026-11-12') = 30, 'BK-2 12.11 difference shows the missing bank charge');
select pg_temp.check((select array_agg(d::text || ':' || tally_mv::int order by d) from bank_tally_daily('2026-11-01', '2026-11-30') where code = 'BK-1' and kind = 'gap')
  = array['2026-11-14:300', '2026-11-15:-100'], 'gap days after the last closing; cancelled voucher ignored');
select pg_temp.check(pg_temp.raises($$select bank_tally_fill_drafts('2026-11-13', '2026-11-30', true)$$), 'boss cannot fill drafts');

select pg_temp.api('admin');
select pg_temp.check((select (bank_tally_fill_drafts('2026-11-13', '2026-11-30', true))->'days'->0->>'accounts') = '2', 'dry run: 2 daily mapped accounts (BK-3 not daily, BK-4 unmapped)');
select pg_temp.check((select count(*) from balance_drafts) = 0, 'dry run writes nothing');
insert into balance_drafts values ('2026-11-15', '{"BK-1":{"tot":1}}', 'Somebody', now());
select bank_tally_fill_drafts('2026-11-13', '2026-11-30', false);
select pg_temp.check((select data from balance_drafts where date = '2026-11-14') = '{"BK-1":{"tot":1800,"rem":"Tally draft"},"BK-2":{"tot":200,"rem":"Tally draft"}}', '14.11 draft = last closing + Tally movement');
select pg_temp.check((select data->'BK-1'->>'tot' from balance_drafts where date = '2026-11-15') = '1', 'an existing draft is never replaced');
select pg_temp.check((select updated_by from balance_drafts where date = '2026-11-14') = 'Tally sync', 'draft marked Tally sync');
select pg_temp.check((select count(*) from balances where date > '2026-11-12') = 0, 'no saved closing is written');

-- Cash Book sync
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, entries) values
 ('Nabiad-Cash & Bank', 'c1', '2026-11-19', 'Receipt', '4149', 100, '[{"ledger":"Shop A","amount":100},{"ledger":"Cash","amount":-100}]'),
 ('Nabiad-Cash & Bank', 'c2', '2026-11-19', 'Payment', '5784', 40, '[{"ledger":"Supplier B","amount":-40},{"ledger":"Cash","amount":40}]'),
 ('Nabiad-Cash & Bank', 'c3', '2026-11-21', 'Payment', '5800', 70, '[{"ledger":"Rent","amount":-60},{"ledger":"Tea","amount":-10},{"ledger":"Cash","amount":70}]'),
 ('Nabiad-Cash & Bank', 'c4', '2026-03-10', 'Receipt', '900', 55, '[{"ledger":"Shop A","amount":55},{"ledger":"Cash","amount":-55}]'),
 ('Nabiad-Cash & Bank', 'c5', '2026-11-21', 'Payment', '5801', 80, '[{"ledger":"Bank One","amount":-80},{"ledger":"Party","amount":80}]');
insert into cash_tally_vouchers(date, type, ref, ledger, amount, report_ledger) values
 ('2026-11-19', 'payment', '(No. :5784)', 'Supplier B', 40, 'Edited Name'),
 ('2026-03-10', 'receipt', 'XLSX-CASH-2026-R02034', 'Shop A', 55, null);
select pg_temp.check((cash_tally_sync_from_mirror('2026-01-01', '2026-11-30', true))->'new' @> '[{"date":"2026-11-19","type":"receipt","n":1}]', 'dry run lists the new 19.11 receipt');
select cash_tally_sync_from_mirror('2026-01-01', '2026-11-30', false);
select pg_temp.check((select count(*) from cash_tally_vouchers) = 4, 'two new vouchers, nothing doubled');
select pg_temp.check((select ledger || '|' || amount from cash_tally_vouchers where ref = '(No. :5800)') = 'Rent|70.00', 'multi-line voucher: biggest ledger, full cash amount');
select pg_temp.check((select report_ledger from cash_tally_vouchers where ref = '(No. :5784)') = 'Edited Name', 'existing row and its edit untouched');
select pg_temp.check(not exists (select 1 from cash_tally_vouchers where date = '2026-03-10' and ref like '(No. :%'), 'XLSX-imported day side is skipped');
select pg_temp.check(exists (select 1 from cashbook_ledgers where name = 'Rent'), 'new ledger added for the Cash Book');
select pg_temp.check((select bool_and(same) from cash_tally_day_check('2026-11-01', '2026-11-30')), 'day check: app = Tally after sync');
select pg_temp.sys();
select cash_tally_sync_from_mirror('2026-01-01', '2026-11-30', false);
select pg_temp.check((select count(*) from cash_tally_vouchers) = 4, 'cron run (no JWT) is allowed and idempotent');

-- inter-company
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, entries, counter_company) values
 ('Nabiad-Cash & Bank', 'i1', '2026-11-03', 'Payment', '1', 1000, '[]', 'Unit A'),
 ('Unit A', 'u1', '2026-11-03', 'Receipt', '7', 1000, '[]', 'Nabiad-Cash & Bank'),
 ('Nabiad-Cash & Bank', 'i2', '2026-11-04', 'Payment', '2', 2000, '[]', 'Unit A'),
 ('Unit A', 'u2', '2026-11-06', 'Receipt', '8', 2000, '[]', 'Nabiad-Cash & Bank'),
 ('Nabiad-Cash & Bank', 'i3', '2026-11-05', 'Payment', '3', 3000, '[]', 'Unit A'),
 ('Unit A', 'u4', '2026-11-05', 'Receipt', '9', 3500, '[]', 'Nabiad-Cash & Bank'),
 ('Nabiad-Cash & Bank', 'sh', '2026-11-07', 'Journal', '4', 400, '[]', 'Unit A'),
 ('Unit A', 'sh', '2026-11-08', 'Journal', '4', 400, '[]', 'Nabiad-Cash & Bank');
select pg_temp.api('admin');
select pg_temp.check((ic_auto_match('2026-01-01')) = '{"guid": 1, "same_day": 1, "suggested": 1}', 'auto match: guid, same day, ±3 days suggested');
select pg_temp.check((select cb_open_n || '/' || unit_open_n || '/' || suggested_n from ic_summary('2026-11-01', '2026-11-30') where unit_company = 'Unit A') = '1/1/1', 'summary counts');
select ic_set('confirm', 'Unit A', 'i2', 'u2', null);
select ic_set('missing', 'Unit A', 'i3', null, 'not posted in Unit A');
select pg_temp.check((select status from ic_links where cb_guid = 'i2') = 'linked', 'suggested pair confirmed');
select pg_temp.check((select status from ic_links where cb_guid = 'i3') = 'missing_unit', 'marked missing in unit');
select pg_temp.check((select array_agg(guid || ':' || coalesce(status, '-') order by guid) from ic_unmatched('Unit A', '2026-11-01', '2026-11-30')) = array['i3:missing_unit', 'u4:-'], 'open list');
update tally_vouchers set deleted = true where guid = 'u1';
select ic_auto_match('2026-01-01');
select pg_temp.check(not exists (select 1 from ic_links where cb_guid = 'i1'), 'auto pair dropped when a side is deleted');
select pg_temp.api('boss');
select pg_temp.check(pg_temp.raises($$select ic_set('link', 'Unit A', 'i1', 'u4', null)$$), 'boss cannot change links');
select pg_temp.check(pg_temp.raises($$select bank_tally_map_set('BK-4', 'Bank One')$$), 'boss cannot change the map');
select pg_temp.api('admin');
select pg_temp.check(pg_temp.raises($$select bank_tally_map_set('BK-4', 'No Such Ledger')$$), 'unknown Tally ledger refused');
select bank_tally_map_set('BK-4', 'Bank Three');
select pg_temp.check((select ledger from bank_tally_map where code = 'BK-4') = 'Bank Three', 'admin maps an account');
