-- Checks schema_ic_reconcile_v2.sql on the reconcile test database (runs after cashbook-ledger-tally-test.sql).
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
create function pg_temp.st(g text) returns text language sql as $$
  select coalesce((select status || ':' || coalesce(unit_guid, '-') from ic_links where unit_company = 'Unit B' and cb_guid = g), 'open') $$;

select pg_temp.sys();
-- Unit B: same-day same-amount vouchers whose voucher numbers are in a different order on each side
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, narration, entries, counter_company) values
 ('Nabiad-Cash & Bank', 'v2c1', '2026-11-24', 'Receipt', '101', 50000, 'Hossen', '[{"ledger":"Unit B","amount":-50000},{"ledger":"Cash","amount":50000}]', 'Unit B'),
 ('Nabiad-Cash & Bank', 'v2c2', '2026-11-24', 'Receipt', '102', 50000, 'Rahim ent', '[{"ledger":"Unit B","amount":-50000},{"ledger":"Cash","amount":50000}]', 'Unit B'),
 ('Nabiad-Cash & Bank', 'v2c3', '2026-11-24', 'Receipt', '103', 50000, 'City Corner', '[{"ledger":"Unit B","amount":-50000},{"ledger":"Cash","amount":50000}]', 'Unit B'),
 ('Unit B', 'v2u1', '2026-11-24', 'Journal', '501', 50000, 'City Corner', '[{"ledger":"NABIAD-CASH & BANK","amount":-50000},{"ledger":"City Corner - ChawkBazar","amount":50000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2u2', '2026-11-24', 'Journal', '502', 50000, 'Rahim ent', '[{"ledger":"NABIAD-CASH & BANK","amount":-50000},{"ledger":"Rahim Enterprise-Dhaka","amount":50000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2u3', '2026-11-24', 'Journal', '503', 50000, 'Hossen', '[{"ledger":"NABIAD-CASH & BANK","amount":-50000},{"ledger":"Hossain Store-Moulvi Bazar","amount":50000}]', 'Nabiad-Cash & Bank'),
 -- different narrations, the party ledger name decides
 ('Nabiad-Cash & Bank', 'v2c4', '2026-11-25', 'Receipt', '104', 100000, 'Brother', '[{"ledger":"Unit B","amount":-100000},{"ledger":"Cash","amount":100000}]', 'Unit B'),
 ('Nabiad-Cash & Bank', 'v2c5', '2026-11-25', 'Receipt', '105', 100000, 'Kamal Gulshan', '[{"ledger":"Unit B","amount":-100000},{"ledger":"Cash","amount":100000}]', 'Unit B'),
 ('Unit B', 'v2u4', '2026-11-25', 'Journal', '504', 100000, 'KS', '[{"ledger":"NABIAD-CASH & BANK","amount":-100000},{"ledger":"Kamal Store-Gulshan","amount":100000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2u5', '2026-11-25', 'Journal', '505', 100000, 'BTC', '[{"ledger":"NABIAD-CASH & BANK","amount":-100000},{"ledger":"Brothers Trade Center-Habibullah Market","amount":100000}]', 'Nabiad-Cash & Bank'),
 -- nothing tells two equal pairs apart -> suggested, not automatic
 ('Nabiad-Cash & Bank', 'v2c6', '2026-11-26', 'Receipt', '106', 7000, null, '[{"ledger":"Unit B","amount":-7000},{"ledger":"Cash","amount":7000}]', 'Unit B'),
 ('Nabiad-Cash & Bank', 'v2c7', '2026-11-26', 'Receipt', '107', 7000, null, '[{"ledger":"Unit B","amount":-7000},{"ledger":"Cash","amount":7000}]', 'Unit B'),
 ('Unit B', 'v2u6', '2026-11-26', 'Journal', '506', 7000, null, '[{"ledger":"NABIAD-CASH & BANK","amount":-7000},{"ledger":"Sundry","amount":7000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2u7', '2026-11-26', 'Journal', '507', 7000, null, '[{"ledger":"NABIAD-CASH & BANK","amount":-7000},{"ledger":"Sundry","amount":7000}]', 'Nabiad-Cash & Bank'),
 -- same narration two days apart -> automatic; same amount two days apart, other narration -> suggested
 ('Nabiad-Cash & Bank', 'v2c8', '2026-11-20', 'Receipt', '108', 33000, 'Babul store', '[{"ledger":"Unit B","amount":-33000},{"ledger":"Cash","amount":33000}]', 'Unit B'),
 ('Unit B', 'v2u8', '2026-11-22', 'Journal', '508', 33000, 'Babul store', '[{"ledger":"NABIAD-CASH & BANK","amount":-33000},{"ledger":"Babul Store-Begum Bazar","amount":33000}]', 'Nabiad-Cash & Bank'),
 ('Nabiad-Cash & Bank', 'v2c9', '2026-11-20', 'Receipt', '109', 44000, 'Alpha', '[{"ledger":"Unit B","amount":-44000},{"ledger":"Cash","amount":44000}]', 'Unit B'),
 ('Unit B', 'v2u9', '2026-11-22', 'Journal', '509', 44000, 'Omega', '[{"ledger":"NABIAD-CASH & BANK","amount":-44000},{"ledger":"Omega Shop","amount":44000}]', 'Nabiad-Cash & Bank'),
 -- one Cash & Bank receipt = five unit receipts
 ('Nabiad-Cash & Bank', 'v2g0', '2026-11-30', 'Receipt', '110', 250000, 'Faisal ASM', '[{"ledger":"Unit B","amount":-250000},{"ledger":"Cash","amount":250000}]', 'Unit B'),
 ('Unit B', 'v2g1', '2026-11-30', 'Receipt', '601', 50000, 'Shop 1', '[{"ledger":"Cash","amount":-50000},{"ledger":"Shop 1","amount":50000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2g2', '2026-11-30', 'Receipt', '602', 150000, 'Shop 2', '[{"ledger":"Cash","amount":-150000},{"ledger":"Shop 2","amount":150000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2g3', '2026-11-30', 'Receipt', '603', 20000, 'Shop 3', '[{"ledger":"Cash","amount":-20000},{"ledger":"Shop 3","amount":20000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2g4', '2026-11-30', 'Receipt', '604', 20000, 'Shop 4', '[{"ledger":"Cash","amount":-20000},{"ledger":"Shop 4","amount":20000}]', 'Nabiad-Cash & Bank'),
 ('Unit B', 'v2g5', '2026-11-30', 'Receipt', '605', 10000, 'Shop 5', '[{"ledger":"Cash","amount":-10000},{"ledger":"Shop 5","amount":10000}]', 'Nabiad-Cash & Bank');
-- the old rule paired same-day vouchers in voucher-number order (wrong here); an Admin link is kept
insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name) values
 ('Unit B', 'v2c1', 'v2u1', 'auto', 'date+amount', 'auto'), ('Unit B', 'v2c3', 'v2u3', 'auto', 'date+amount', 'auto');
select pg_temp.check((select count(*) from ic_links where unit_company = 'Unit A') > 0, 'Unit A links from the earlier checks exist');
create temp table _before as select unit_company, cb_guid, unit_guid, status from ic_links where status in ('linked', 'missing_unit', 'missing_cb', 'ignored');

\i database/migrations/schema_ic_reconcile_v2.sql
\i database/migrations/schema_ic_reconcile_v2.sql
\o /dev/null

select pg_temp.check((select count(*) from ic_links_backup_20261203 where cb_guid = 'v2c1' and unit_guid = 'v2u1') = 1, 'backup holds the old pairs');
select pg_temp.check(not exists (select 1 from _before b where not exists (select 1 from ic_links l where (l.unit_company, l.cb_guid, l.unit_guid, l.status)
  is not distinct from (b.unit_company, b.cb_guid, b.unit_guid, b.status))), 'Admin links and marks are kept by the re-match');
select pg_temp.check(pg_temp.st('v2c1') = 'auto:v2u3' and pg_temp.st('v2c2') = 'auto:v2u2' and pg_temp.st('v2c3') = 'auto:v2u1',
  'same day, same amount: paired by narration, wrong voucher-number pairs fixed');
select pg_temp.check(pg_temp.st('v2c4') = 'auto:v2u5' and pg_temp.st('v2c5') = 'auto:v2u4', 'party ledger name decides ("Brother" -> Brothers Trade Center)');
select pg_temp.check((select method from ic_links where cb_guid = 'v2c4') = 'date+amount+name', 'method shows the name match');
select pg_temp.check((select array_agg(status || ':' || method order by cb_guid) from ic_links where cb_guid in ('v2c6', 'v2c7'))
  = array['suggested:date+amount (tie)', 'suggested:date+amount (tie)'], 'equal pairs with nothing to tell apart are only suggested');
select pg_temp.check(pg_temp.st('v2c8') = 'auto:v2u8', 'same narration within 3 days is automatic');
select pg_temp.check(pg_temp.st('v2c9') = 'suggested:v2u9', 'same amount within 3 days, other narration: suggested');
select pg_temp.check(pg_temp.st('v2g0') = 'open', 'group receipt stays open for the Admin');
select pg_temp.check(ic_words('Hossen  & Brothers Trade-Center 2026') = array['brot', 'cent', 'hoss'], 'words: first 4 letters, common words and numbers left out');

select pg_temp.api('staff');
select pg_temp.check(pg_temp.raises($$select * from ic_list('Unit B', '2026-11-01', '2026-11-30', 'all')$$), 'staff cannot read the list');
select pg_temp.api('boss');
select pg_temp.check(pg_temp.raises($$select ic_link_group('Unit B', array['v2g0'], array['v2g1','v2g2','v2g3','v2g4','v2g5'], null)$$), 'boss cannot group');
select pg_temp.check(pg_temp.raises($$select ic_confirm_all('Unit B', '2026-11-01', '2026-11-30')$$), 'boss cannot confirm all');
select pg_temp.check((select count(*) from ic_list('Unit B', '2026-11-01', '2026-11-30', 'all')) = 24, 'boss reads every voucher with mode all');

select pg_temp.api('admin');
select pg_temp.check(pg_temp.raises($$select ic_link_group('Unit B', array['v2g0'], array['v2g1','v2g2','v2g3','v2g4'], null)$$), 'a 10,000 difference needs a note');
select pg_temp.check(pg_temp.raises($$select ic_link_group('Unit B', array['v2g0'], array['nope'], 'x')$$), 'unknown voucher refused');
select pg_temp.check((ic_link_group('Unit B', array['v2g0'], array['v2g1','v2g2','v2g3','v2g4','v2g5'], null))->>'diff' = '0', 'group of 1 + 5 with equal totals');
select pg_temp.check((select count(distinct grp) || '/' || count(*) from ic_links where status = 'grouped') = '1/6', 'one group, one row per voucher');
select pg_temp.check((select matched_n || '/' || cb_open_n || '/' || unit_open_n from ic_summary('2026-11-01', '2026-11-30') where unit_company = 'Unit B') = '7/0/0',
  'summary: grouped counts as matched, nothing open');
select pg_temp.check(not exists (select 1 from ic_list('Unit B', '2026-11-01', '2026-11-30', 'open') where guid like 'v2g%'), 'grouped vouchers leave the open list');
select pg_temp.check((select count(*) from ic_list('Unit B', '2026-11-01', '2026-11-30', 'all') where grp is not null) = 6, 'mode all shows the group');
select pg_temp.check((select count(*) from ic_unmatched('Unit B', '2026-11-01', '2026-11-30') where guid like 'v2g%') = 0, 'old open list also skips the group');
select ic_set('clear', 'Unit B', null, 'v2g3');
select pg_temp.check(not exists (select 1 from ic_links where status = 'grouped'), 'clearing one voucher reopens the whole group');
select pg_temp.check((ic_link_group('Unit B', array['v2g0'], array['v2g1','v2g2','v2g3','v2g4'], 'Shop 5 still to post'))->>'diff' = '10000', 'a difference is allowed with a note');
select ic_set('link', 'Unit B', 'v2g0', 'v2g5');
select pg_temp.check((select count(*) from ic_links where status = 'grouped') = 0 and pg_temp.st('v2g0') = 'linked:v2g5', 'linking a grouped voucher replaces its group');
select pg_temp.check((select count(*) from audit_log where tbl = 'ic_links' and action = 'group') = 2, 'groups are written to the audit log');
select pg_temp.check(ic_confirm_all('Unit B', '2026-11-01', '2026-11-30') = 3, 'confirm all: 3 suggested pairs');
select pg_temp.check(not exists (select 1 from ic_links where unit_company = 'Unit B' and status = 'suggested'), 'no suggested pair left');
select pg_temp.check(pg_temp.raises($$insert into ic_links(unit_company, cb_guid, unit_guid, status) values ('Unit B', 'zz', 'zz2', 'grouped')$$), 'grouped row needs a group id and one side');
select pg_temp.sys();
select pg_temp.check((ic_auto_match('2026-01-01'))->>'same_day' = '0', 'cron run: nothing new, idempotent');
