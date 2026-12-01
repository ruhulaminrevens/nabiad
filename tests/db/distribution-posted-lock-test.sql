-- Checks schema_distribution_posted_lock.sql on a throw-away database (see tests/db/run.sh).
-- Runs after distribution-posting-correction-test.sql in the same database.
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.as_role(r text, uid text default '') returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', uid, false) $$;
-- true when the statement is refused (and nothing changed)
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.amount(cid text) returns numeric language sql as $$
  select amount from public.dist_collections where id = cid::uuid $$;
create function pg_temp.gone(cid text) returns boolean language sql as $$
  select not exists (select 1 from public.dist_collections where id = cid::uuid) $$;

select pg_temp.as_role('');
insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
 ('00000000-0000-0000-0000-0000000000c1', '2026-12-01', '00000000-0000-0000-0000-000000000001', 10, 'X-1', 'pending', '2026-12-01'),
 ('00000000-0000-0000-0000-0000000000c2', '2026-12-01', '00000000-0000-0000-0000-000000000001', 20, 'X-1', 'pending', '2026-12-01'),
 ('00000000-0000-0000-0000-0000000000c3', '2026-12-01', '00000000-0000-0000-0000-000000000001', 30, 'X-1', 'pending', '2026-12-01'),
 ('00000000-0000-0000-0000-0000000000c4', '2026-12-01', '00000000-0000-0000-0000-000000000001', 40, 'X-1', 'pending', '2026-12-01'),
 ('00000000-0000-0000-0000-0000000000c5', '2026-12-01', '00000000-0000-0000-0000-000000000001', 50, 'X-1', 'pending', '2026-12-01');

-- Not in Tally posting: nothing changes.
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
update dist_collections set amount = 11 where id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.check(pg_temp.amount('00000000-0000-0000-0000-0000000000c1') = 11, 'pending collection: edit works');
delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c1';
select pg_temp.check(pg_temp.gone('00000000-0000-0000-0000-0000000000c1'), 'pending collection: delete works');

select pg_temp.as_role('');
update dist_collections set status = 'approved', decided_at = now() where id::text like '%0c_';
select pg_temp.check((select count(*) from distribution_posting_queue where collection_id::text like '%0c_') = 4, 'four collections queued');
update distribution_posting_queue set send_reserved_at = now() where collection_id::text like '%0c3';
update distribution_posting_queue set send_reserved_at = now(), verified_at = now(),
  tally_guid = 'g-' || right(collection_id::text, 2), tally_voucher_number = '3' || right(collection_id::text, 2),
  tally_master_id = '7' || right(collection_id::text, 1), tally_alter_id = '60'
where collection_id::text ~ '0c[45]$';

-- Queued (c2) and being sent (c3).
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c2'$$), 'queued: delete refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 21 where id = '00000000-0000-0000-0000-0000000000c2'$$), 'queued: edit refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 31 where id = '00000000-0000-0000-0000-0000000000c3'$$), 'being sent: edit refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'pending' where id = '00000000-0000-0000-0000-0000000000c3'$$), 'being sent: back to Pending refused');
select pg_temp.check(pg_temp.amount('00000000-0000-0000-0000-0000000000c2') = 20 and pg_temp.amount('00000000-0000-0000-0000-0000000000c3') = 30, 'queued values unchanged');

-- Posted (c4): only the Admin's Edit -> Tally path and Cancel.
select pg_temp.check(pg_temp.refused($$delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c4'$$), 'posted: delete refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'pending' where id = '00000000-0000-0000-0000-0000000000c4'$$), 'posted: back to Pending refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'hold' where id = '00000000-0000-0000-0000-0000000000c4'$$), 'posted: Hold refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set party_id = null where id = '00000000-0000-0000-0000-0000000000c4'$$), 'posted: party must stay from the list');
select pg_temp.as_role('staff', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 41 where id = '00000000-0000-0000-0000-0000000000c4'$$), 'posted: non-Admin edit refused');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
update dist_collections set amount = 42, account = 'X-2' where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.check(pg_temp.amount('00000000-0000-0000-0000-0000000000c4') = 42, 'posted: Admin edit works (Edit -> Tally path)');
select pg_temp.check((select posting_status from public.distribution_collection_posting_status(array['00000000-0000-0000-0000-0000000000c4'::uuid])) = 'correction_needed',
  'posted: edit waits for the Admin''s Tally approval');
update dist_collections set decided_at = now() where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.check(true, 'posted: other columns can still change');

-- A Tally update in progress or waiting for review (b1 from the correction test) locks the values.
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 19 where id = '00000000-0000-0000-0000-0000000000b1'$$), 'correction reserved: edit refused');

-- Cancel (c4), then the voucher must be cancelled in Tally before delete.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.check((select status from dist_collections where id = '00000000-0000-0000-0000-0000000000c4') = 'cancelled', 'posted: Cancel works');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 43 where id = '00000000-0000-0000-0000-0000000000c4'$$), 'cancelled: edit refused');
select pg_temp.check(pg_temp.refused($$delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c4'$$), 'cancelled, Tally not yet cancelled: delete refused');
update dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.check((select status from dist_collections where id = '00000000-0000-0000-0000-0000000000c4') = 'approved', 'undo Cancel before the Bridge acts still works');
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.check(complete_distribution_manual_cancel('00000000-0000-0000-0000-0000000000c4'), 'manual Tally step marked complete');
delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.check(pg_temp.gone('00000000-0000-0000-0000-0000000000c4'), 'manual step complete: delete works');

update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000c5';
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(confirm_distribution_cancel('00000000-0000-0000-0000-0000000000c5', 'g-c5'), 'Bridge confirms the Tally cancel');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c5';
select pg_temp.check(pg_temp.gone('00000000-0000-0000-0000-0000000000c5'), 'Tally cancelled: delete works');

-- Owner maintenance: only a direct session that asks for it, never an API request.
begin;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
set local nabiad.allow_posted_change = 'on';
select pg_temp.check(pg_temp.refused($$delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c2'$$), 'API request cannot use the owner switch');
commit;
begin;
set local nabiad.allow_posted_change = 'on';
delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check(pg_temp.gone('00000000-0000-0000-0000-0000000000c2'), 'owner switch in a direct session works');
rollback;
select pg_temp.check(not pg_temp.gone('00000000-0000-0000-0000-0000000000c2'), 'switch is off again after the transaction');
select pg_temp.check(not has_function_privilege('authenticated', 'public.guard_distribution_posted_collection()', 'execute'), 'guard not callable by users');
