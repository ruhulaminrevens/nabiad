-- Checks schema_bank_tally_draft_refresh.sql on the reconcile test database (runs after ic-reconcile-v2-test.sql).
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

-- state from cashbank-reconcile-test.sql: saved closings to 12.11, Tally draft 14.11 (BK-1 1800, BK-2 200),
-- a person's draft on 15.11, BK-4 mapped to Bank Three later
select pg_temp.sys();
\i database/migrations/schema_bank_tally_draft_refresh.sql
\i database/migrations/schema_bank_tally_draft_refresh.sql
\o /dev/null
create temp table _a as select count(*) n from audit_log where tbl = 'balance_drafts' and action = 'tally_refresh';
select pg_temp.check((select count(*) from balance_drafts_backup_20261203b where date = '2026-11-14') = 1, 'backup holds the drafts');
select pg_temp.check((select data from balance_drafts where date = '2026-11-14') = '{"BK-1":{"tot":1800,"rem":"Tally draft"},"BK-2":{"tot":200,"rem":"Tally draft"},"BK-4":{"tot":70,"rem":"Tally draft"}}', '14.11 Tally draft brought up to date (BK-4 mapped later added)');

-- a voucher added in Tally later for 14.11, and the 14.11 draft discarded and made again
insert into tally_vouchers(company, guid, vdate, vtype, vno, amount, entries) values
 ('Nabiad-Cash & Bank', 'rb1', '2026-11-14', 'Receipt', '91', 50, '[{"ledger":"Bank One","amount":-50},{"ledger":"Party","amount":50}]'),
 ('Nabiad-Cash & Bank', 'rb2', '2026-11-22', 'Payment', '92', 20, '[{"ledger":"Bank Two","amount":20},{"ledger":"Charge","amount":-20}]');
select pg_temp.api('staff');
select pg_temp.check(pg_temp.raises($$select bank_tally_refresh_drafts('2026-11-30')$$), 'staff cannot refresh drafts');
select pg_temp.api('admin');
select pg_temp.check((bank_tally_refresh_drafts('2026-11-30')) @> '{"from": "2026-11-13", "inserted": 1, "updated": 8, "kept": ["2026-11-15"]}', 'refresh: later drafts updated, 22.11 added, person''s 15.11 draft kept');
select pg_temp.check((select data->'BK-1'->>'tot' from balance_drafts where date = '2026-11-14') = '1850', '14.11 draft follows the new Tally voucher');
select pg_temp.check((select data->'BK-1'->>'tot' || '/' || (data->'BK-2'->>'tot') from balance_drafts where date = '2026-11-22') = '1830/180', '22.11 draft = last closing + Tally movement to that day');
select pg_temp.check((select data->'BK-1'->>'tot' from balance_drafts where date = '2026-11-15') = '1', 'a person''s draft is never replaced');
delete from balance_drafts where date = '2026-11-14';
select pg_temp.check((bank_tally_refresh_drafts('2026-11-30'))->>'inserted' = '1', 'a discarded Tally draft is made again');
select pg_temp.check((bank_tally_refresh_drafts('2026-11-30')) @> '{"inserted": 0, "updated": 0}', 'nothing new: nothing written');
select pg_temp.check((select count(*) from audit_log where tbl = 'balance_drafts' and action = 'tally_refresh') = (select n from _a) + 2, 'audit row only when a draft changed');
-- staff save 14.11: later drafts are anchored on it, 14.11 itself is never touched again
insert into balances(date, code, total) values ('2026-11-14', 'BK-1', 1900), ('2026-11-14', 'BK-2', 200);
select bank_tally_refresh_drafts('2026-11-30');
select pg_temp.check((select data->'BK-1'->>'tot' from balance_drafts where date = '2026-11-22') = '1880', 'after a saved closing, later drafts start from it');
select pg_temp.check((select total from balances where date = '2026-11-14' and code = 'BK-1') = 1900, 'saved closing untouched');
select pg_temp.check((select count(*) from balances where date > '2026-11-14') = 0, 'no saved closing is written');
select pg_temp.sys();
select pg_temp.check((bank_tally_refresh_drafts('2026-11-30')) ? 'inserted', 'cron run (no JWT) is allowed');
