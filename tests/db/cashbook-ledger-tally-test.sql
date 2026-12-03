-- Checks schema_cashbook_ledger_tally.sql on the reconcile test database (runs after cashbank-reconcile-test.sql).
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

select pg_temp.sys();
-- an old name Tally never used with Cash, and an inter-company ledger used on unit vouchers
insert into cashbook_ledgers(name, kind, created_by, cat_r) values ('Old Party Name', 'both', 'excel-import', 'cz_cos');
insert into tally_ledgers values ('Unit Alpha', 'Nabiad-Cash & Bank', 'Sundry Creditors'), ('Unit Alpha', 'Other Ledger', 'Indirect Expenses');
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, entries, counter_company) values
 ('Nabiad-Cash & Bank', 'lt1', '2026-11-02', 'Payment', '7001', 500, '[{"ledger":"Unit Alpha Ledger","amount":-500},{"ledger":"Cash","amount":500}]', 'Unit Alpha'),
 ('Nabiad-Cash & Bank', 'lt2', '2026-11-03', 'Payment', '7002', 600, '[{"ledger":"Unit Alpha Ledger","amount":-600},{"ledger":"Cash","amount":600}]', 'Unit Alpha'),
 ('Nabiad-Cash & Bank', 'lt3', '2026-11-04', 'Receipt', '7003', 700, '[{"ledger":"Unit Alpha Ledger","amount":700},{"ledger":"Cash","amount":-700}]', 'Unit Alpha'),
 ('Nabiad-Cash & Bank', 'lt4', '2025-12-30', 'Payment', '6999', 10, '[{"ledger":"Last Year Only","amount":-10},{"ledger":"Cash","amount":10}]', null),
 ('Nabiad-Cash & Bank', 'lt5', '2026-11-05', 'Journal', '7004', 10, '[{"ledger":"Journal Only","amount":-10},{"ledger":"Cash","amount":10}]', null);

\i database/migrations/schema_cashbook_ledger_tally.sql
\i database/migrations/schema_cashbook_ledger_tally.sql
\o /dev/null

select pg_temp.check((select in_tally and active and origin = 'tally' from cashbook_ledgers where name = 'Shop A'), 'ledger used with Cash in Tally is marked and stays active');
select pg_temp.check((select not active and not in_tally and origin = 'old' and cat_r = 'cz_cos' from cashbook_ledgers where name = 'Old Party Name'), 'old name switched off, not deleted, mapping kept');
select pg_temp.check((select in_tally and ic_hint = 'Unit Alpha' from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'new Tally ledger added with its unit company hint');
select pg_temp.check(not exists (select 1 from cashbook_ledgers where name in ('Last Year Only', 'Journal Only')), 'only 2026 Receipt/Payment cash ledgers are added');
select pg_temp.check((select ic_hint from cashbook_ledgers where name = 'Shop A') is null, 'no hint on an ordinary ledger');
select pg_temp.check((select count(*) from cashbook_ledgers_backup_20261203 where name = 'Old Party Name' and active) = 1, 'backup holds the old state');

select pg_temp.api('staff');
select pg_temp.check(pg_temp.raises($$select cashbook_ledgers_tally_refresh()$$), 'staff cannot run the refresh');
select pg_temp.check(pg_temp.raises($$select cashbook_ledger_ic_set((select id from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'Unit Alpha', 'Nabiad-Cash & Bank')$$), 'staff cannot map inter-company');

select pg_temp.api('admin');
select pg_temp.check(pg_temp.raises($$select cashbook_ledger_ic_set((select id from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'Unit Alpha', 'No Such Ledger')$$), 'unknown unit ledger refused');
select pg_temp.check(pg_temp.raises($$select cashbook_ledger_ic_set((select id from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'Unit Alpha', null)$$), 'company without ledger refused');
select cashbook_ledger_ic_set((select id from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'Unit Alpha', 'Nabiad-Cash & Bank');
select pg_temp.check((select ic_company = 'Unit Alpha' and ic_ledger = 'Nabiad-Cash & Bank' and ic_by = 'Admin One' from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'admin maps the inter-company ledger');
select pg_temp.check(exists (select 1 from audit_log where tbl = 'cashbook_ledgers' and row_key = 'Unit Alpha Ledger'), 'map change is audited');
select cashbook_ledgers_tally_refresh();
select pg_temp.check((select ic_company from cashbook_ledgers where name = 'Unit Alpha Ledger') = 'Unit Alpha', 'refresh keeps the admin map');
select cashbook_ledger_ic_set((select id from cashbook_ledgers where name = 'Unit Alpha Ledger'), null, null);
select pg_temp.check((select ic_company is null and ic_by is null from cashbook_ledgers where name = 'Unit Alpha Ledger'), 'admin clears the map');

-- a new Tally cash ledger appears on the next refresh, active
select pg_temp.sys();
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, entries) values
 ('Nabiad-Cash & Bank', 'lt6', '2026-12-01', 'Payment', '7010', 80, '[{"ledger":"Fresh Ledger","amount":-80},{"ledger":"Cash","amount":80}]');
select pg_temp.check((cashbook_ledgers_tally_refresh()->>'added')::int = 1, 'refresh adds a new Tally ledger');
select pg_temp.check((select active and in_tally from cashbook_ledgers where name = 'Fresh Ledger'), 'new Tally ledger is active');
-- an admin-added ledger is not switched off by a re-run
insert into cashbook_ledgers(name, kind, created_by) values ('Admin Added', 'both', 'Admin One');
set client_min_messages = warning;
\i database/migrations/schema_cashbook_ledger_tally.sql
\o /dev/null
select pg_temp.check((select active and origin = 'admin' from cashbook_ledgers where name = 'Admin Added'), 'admin-added ledger stays active');
\o
