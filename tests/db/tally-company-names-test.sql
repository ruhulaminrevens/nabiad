-- Checks for schema_tally_company_names.sql and schema_tally_one_cash_bank.sql (made-up data only). Runs after tally-live-sync-test.sql.
\set ON_ERROR_STOP 1
\o /dev/null

set t.role = 'admin'; set role authenticated;
do $$ begin perform public.tally_set_company_names('{}'); raise exception 'FAIL: admin could set names';
  exception when insufficient_privilege then raise notice 'PASS: only the Bridge sets company names'; end $$;
do $$ begin perform 1 from public.tally_company_names; raise exception 'FAIL: table readable';
  exception when insufficient_privilege then raise notice 'PASS: no direct access to the table'; end $$;
reset role; set t.role = 'sales'; set role authenticated;
do $$ begin perform public.tally_live_mark(); raise exception 'FAIL: sales could read';
  exception when insufficient_privilege then raise notice 'PASS: Sales cannot read the mark'; end $$;
reset role; set role anon;
do $$ begin perform public.tally_live_mark(); raise exception 'FAIL: anon could read';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot read the mark'; end $$;
reset role;

set t.role = 'bridge'; set role authenticated;
select public.tally_set_company_names('{"Depo": "Depo New", "Co X": "Co X & Sons"}');
do $$ begin perform public.tally_set_company_names('{"Depo": ""}'); raise exception 'FAIL: empty name taken';
  exception when invalid_parameter_value then raise notice 'PASS: an empty name is refused'; end $$;
reset role; set t.role = 'boss'; set role authenticated;
select tt.expect(public.tally_live_mark()->'names' = '{"Depo": "Depo New", "Co X": "Co X & Sons"}' and public.tally_live_mark()->>'at' is not null, 'the app reads the names and the time');
reset role;
update public.tally_refresh_state set computed_at = '2020-01-01', checked_at = '2020-01-01' where job = 'names';
set t.role = 'bridge'; set role authenticated; select public.tally_set_company_names('{"Depo": "Depo New", "Co X": "Co X & Sons"}'); reset role;
select tt.expect((select computed_at = '2020-01-01' and checked_at > now() - interval '1 minute' from public.tally_refresh_state where job = 'names'), 'the same names again are not a change');
set t.role = 'bridge'; set role authenticated; select public.tally_set_company_names('{}'); reset role;
select tt.expect(not exists (select 1 from public.tally_company_names) and (select computed_at > '2020-01-01' from public.tally_refresh_state where job = 'names'), 'named back: the list is empty and that is a change');

-- the second Cash & Bank copy
create table if not exists public.ic_links (unit_company text, cb_guid text, unit_guid text);
alter table public.tally_vouchers add column if not exists counter_company text;
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries, cancelled, deleted, counter_company)
  select 'NABIAD-CASH & BANK', guid, vdate, vtype, amount, entries, cancelled, deleted, counter_company from public.tally_vouchers where company = 'Nabiad-Cash & Bank';
insert into public.tally_ledgers (company, name, parent) select 'NABIAD-CASH & BANK', name, parent from public.tally_ledgers where company = 'Nabiad-Cash & Bank';
update public.tally_vouchers set counter_company = 'NABIAD-CASH & BANK' where company = 'Depo' and guid = 'other';
insert into public.tally_sync_runs (company, kind, started_at, finished_at, ok) values ('NABIAD-CASH & BANK', 'daybook', now() - interval '1 hour', now(), true);
create table tt.cb as select * from public.tally_vouchers where company = 'Nabiad-Cash & Bank';
