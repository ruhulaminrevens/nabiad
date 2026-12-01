-- Checks for schema_tally_snapshot_skip_unchanged.sql on a throw-away database (no project data).
-- The real compute functions are replaced by stubs that count their calls, so the test proves WHEN
-- a recompute happens, not what it computes (the compute bodies are unchanged by the migration).
\set ON_ERROR_STOP 1
\o /dev/null

create schema if not exists tt;
create or replace function tt.calls(p text) returns int language sql as $$ select coalesce((select n from t_calls where fn = p), 0) $$;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
-- make this session's table counters visible to the next statement (PostgreSQL 15+)
create or replace function tt.flush() returns void language plpgsql as $$ begin perform pg_stat_force_next_flush(); end $$;

-- 1. first run computes and stores the signature
select public.tally_snapshot_refresh();
select public.tally_recon_refresh();
select tt.expect(tt.calls('overview') = 1 and tt.calls('filters') = 1, 'first snapshot run computes');
select tt.expect(tt.calls('balance') = 1 and tt.calls('coverage') = 1 and tt.calls('shared') = 1, 'first recon run computes');
select tt.expect((select count(*) from public.tally_refresh_state) = 2, 'state stored for both jobs');

-- 2. no data change: skip, but refreshed_at moves forward
update public.tally_snapshot set refreshed_at = now() - interval '9 minutes';
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select public.tally_recon_refresh();
select tt.expect(tt.calls('overview') = 1 and tt.calls('balance') = 1, 'unchanged data: no recompute');
select tt.expect((select bool_and(refreshed_at > now() - interval '1 minute') from public.tally_snapshot), 'unchanged data: refreshed_at moved to now');
select tt.expect((select sum(skipped) from public.tally_refresh_state) = 2, 'skips are counted');

-- 3. a voucher insert triggers a recompute of both jobs
insert into public.tally_vouchers(company, guid, vdate, vno, amount, entries, deleted) values ('B', 'g9', '2026-11-30', '9', 10, '[]', false);
select tt.flush();
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select public.tally_recon_refresh();
select tt.expect(tt.calls('overview') = 2 and tt.calls('balance') = 2, 'voucher insert: recompute');

-- 4. an update (for example a Bridge re-sync of an altered voucher) triggers a recompute
update public.tally_vouchers set amount = 11 where guid = 'g9';
select tt.flush();
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 3, 'voucher update: recompute');

-- 5. a ledger change triggers a recompute
insert into public.tally_ledgers(company, name) values ('B', 'New ledger');
select tt.flush();
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 4, 'ledger insert: recompute');

-- 6. delete and truncate trigger a recompute
delete from public.tally_vouchers where guid = 'g9';
select tt.flush();
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 5, 'voucher delete: recompute');
truncate public.tally_ledgers;
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 6, 'truncate (new file node): recompute');

-- 7. the 6-hour forced recompute, and a missing snapshot row, both recompute
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 6, 'still unchanged: skip');
update public.tally_refresh_state set computed_at = now() - interval '7 hours' where job = 'snapshot';
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 7, 'computed over 6 hours ago: recompute');
delete from public.tally_snapshot where key = 'filters';
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = 8 and exists (select 1 from public.tally_snapshot where key = 'filters'), 'missing snapshot row: recompute');

-- 8. a statistics reset changes the signature, so it recomputes
select pg_stat_reset();
select pg_stat_clear_snapshot();
select public.tally_recon_refresh();
select tt.expect(tt.calls('balance') = 3, 'statistics reset: recompute');

-- 9. signed-in app users cannot call the refresh functions or read the state
set role authenticated;
do $$ begin perform public.tally_snapshot_refresh(); raise exception 'FAIL: authenticated could run the refresh'; exception when insufficient_privilege then raise notice 'PASS: authenticated cannot run the refresh'; end $$;
do $$ begin perform public.tally_input_sig(); raise exception 'FAIL: authenticated could read the signature'; exception when insufficient_privilege then raise notice 'PASS: authenticated cannot read the signature'; end $$;
do $$ begin perform 1 from public.tally_refresh_state; raise exception 'FAIL: authenticated could read the state'; exception when insufficient_privilege then raise notice 'PASS: authenticated cannot read the state'; end $$;
reset role;
