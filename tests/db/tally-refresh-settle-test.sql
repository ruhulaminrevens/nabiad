-- Checks for schema_tally_refresh_settle.sql (P1b). Runs after tally-snapshot-skip-test.sql on the same
-- throw-away database, with the stub compute functions that count their calls.
\set ON_ERROR_STOP 1
\o /dev/null

create or replace function tt.write(p text) returns void language plpgsql as $$
begin insert into public.tally_vouchers(company, guid, vdate, vno, amount, entries, deleted) values ('B', p, '2026-11-30', p, 1, '[]', false);
  perform pg_stat_force_next_flush(); end $$;

create table if not exists tt.mark(k text primary key, v int);
create or replace function tt.set(k text, v int) returns void language sql as $$ insert into tt.mark values (k, v) on conflict (k) do update set v = excluded.v $$;
create or replace function tt.get(p text) returns int language sql as $$ select v from tt.mark where k = p $$;

-- start from a fresh full compute
delete from public.tally_refresh_state;
select public.tally_snapshot_refresh();
select public.tally_recon_refresh();
select tt.set('o', tt.calls('overview')), tt.set('b', tt.calls('balance'));
select tt.expect((select count(*) from public.tally_refresh_state where seen_sig is null) = 2, 'no state: full compute, nothing pending');

-- 1. unchanged: skip
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o'), 'unchanged: skip');

-- 2. a write: the first tick waits (refreshed_at still moves), the next quiet tick computes once
select tt.write('s1');
\c
\o /dev/null
select pg_stat_clear_snapshot();
update public.tally_snapshot set refreshed_at = now() - interval '9 minutes';
select public.tally_snapshot_refresh();
select public.tally_recon_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') and tt.calls('balance') = tt.get('b'), 'new write: wait one tick');
select tt.expect((select bool_and(refreshed_at > now() - interval '1 minute') from public.tally_snapshot), 'waiting: refreshed_at moved');
select tt.expect((select sum(waited) from public.tally_refresh_state) = 2, 'waits are counted');
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select public.tally_recon_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') + 1 and tt.calls('balance') = tt.get('b') + 1, 'quiet tick after the write: compute');
select tt.expect((select count(*) from public.tally_refresh_state where seen_sig is null) = 2, 'pending cleared after compute');
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') + 1, 'then unchanged: skip');

-- 3. a sync still writing at the next tick keeps waiting, then computes once when it stops
select tt.set('o', tt.calls('overview'));
select tt.write('s2');
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.write('s3');
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o'), 'still writing: keep waiting');
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') + 1, 'writes stopped: one compute for the whole sync');

-- 4. never wait when the last full compute is an hour old
select tt.set('o', tt.calls('overview'));
update public.tally_refresh_state set computed_at = now() - interval '61 minutes' where job = 'snapshot';
select tt.write('s4');
\c
\o /dev/null
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') + 1, 'summary an hour old: compute without waiting');

-- 5. the 6-hour safety compute and a missing snapshot row still compute
select tt.set('o', tt.calls('overview'));
update public.tally_refresh_state set computed_at = now() - interval '7 hours' where job = 'snapshot';
select pg_stat_clear_snapshot();
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') + 1, 'unchanged but 6 hours old: compute');
delete from public.tally_snapshot where key = 'filters';
select public.tally_snapshot_refresh();
select tt.expect(tt.calls('overview') = tt.get('o') + 2, 'missing snapshot row: compute');

-- 6. app users cannot call the decision function
set role authenticated;
do $$ begin perform public.tally_refresh_should_compute('snapshot', 'x', true); raise exception 'FAIL: authenticated could call the decision'; exception when insufficient_privilege then raise notice 'PASS: authenticated cannot call the decision'; end $$;
reset role;
