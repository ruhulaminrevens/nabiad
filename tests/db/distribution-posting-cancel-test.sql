-- Checks schema_distribution_posting_cancel.sql on a throw-away database (see tests/db/run.sh).
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.as_role(r text, uid text default '') returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', uid, false) $$;
create function pg_temp.st(cid text) returns text language sql as $$
  select posting_status from public.distribution_collection_posting_status(array[cid::uuid]) $$;
create function pg_temp.age(cid text) returns void language sql as $$
  update public.dist_collections set updated_at = now() - interval '5 minutes' where id = cid::uuid $$;

update distribution_posting_settings set eligible_from = '2026-01-01', automatic_enabled = true,
  pilot_bridge_user_id = '00000000-0000-0000-0000-00000000000b';
insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
 ('00000000-0000-0000-0000-0000000000a1', '2026-11-29', '00000000-0000-0000-0000-000000000001', 700, 'X-1', 'pending', '2026-11-29'),
 ('00000000-0000-0000-0000-0000000000a2', '2026-11-29', '00000000-0000-0000-0000-000000000001', 50, 'X-1', 'pending', '2026-11-29');
update dist_collections set status = 'approved', decided_at = now();
update distribution_posting_queue set send_reserved_at = now(), verified_at = now(),
  tally_guid = 'g-' || right(collection_id::text, 2), tally_voucher_number = '1' || right(collection_id::text, 2),
  tally_master_id = '9' || right(collection_id::text, 1);
update dist_collections set status = 'cancelled';
alter table dist_collections disable trigger touch_dist_col;
select pg_temp.age('00000000-0000-0000-0000-0000000000a1');
alter table dist_collections enable trigger touch_dist_col;

select pg_temp.as_role('admin');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000a1') = 'manual_pending', 'switch off: manual step as before');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from list_distribution_cancel_work()) = 0, 'switch off: no Bridge work');
select pg_temp.check(not reserve_distribution_cancel_send('00000000-0000-0000-0000-0000000000a1'), 'switch off: reserve refused');

update distribution_posting_settings set automatic_cancel_enabled = true;
select pg_temp.check((select array_agg(collection_id::text) from list_distribution_cancel_work()) = array['00000000-0000-0000-0000-0000000000a1'],
  'only collections cancelled 2+ minutes ago are offered');
select pg_temp.as_role('admin');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000a2') = 'cancel_queued', 'switch on: cancel queued');
select pg_temp.as_role('user', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check(not reserve_distribution_cancel_send('00000000-0000-0000-0000-0000000000a1'), 'other users cannot reserve');
select pg_temp.check((select count(*) from distribution_collection_posting_status(array['00000000-0000-0000-0000-0000000000a1'::uuid])) = 0, 'status is admin-only');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(report_distribution_cancel_review('00000000-0000-0000-0000-0000000000a1', 'company closed'), 'review before reserve recorded');
select pg_temp.check((select count(*) from list_distribution_cancel_work()) = 1, 'failure before reserve is retried');
select pg_temp.check(reserve_distribution_cancel_send('00000000-0000-0000-0000-0000000000a1'), 'reserve once');
select pg_temp.check(not reserve_distribution_cancel_send('00000000-0000-0000-0000-0000000000a1'), 'never reserve twice');
select pg_temp.check((select bool_and(reserved) from list_distribution_cancel_work()), 'reserved row offered only for read-back');
select pg_temp.as_role('admin');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000a1') = 'cancel_pending', 'reserved: cancel pending');
do $$ begin
  update dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000a1';
  raise exception 'FAIL: re-approve after Tally cancel was allowed';
exception when sqlstate 'P0001' then
  if sqlerrm like 'FAIL:%' then raise; end if;
  raise notice 'PASS: re-approve blocked once the Tally cancel is reserved';
end $$;
update dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.check((select status from dist_collections where id = '00000000-0000-0000-0000-0000000000a2') = 'approved', 'undo of Cancel still works before the Bridge acts');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(not confirm_distribution_cancel('00000000-0000-0000-0000-0000000000a1', 'g-zz'), 'confirm needs the posted GUID');
select pg_temp.check(not confirm_distribution_cancel('00000000-0000-0000-0000-0000000000a2', 'g-a2'), 'confirm needs a cancelled collection');
select pg_temp.check(confirm_distribution_cancel('00000000-0000-0000-0000-0000000000a1', 'g-a1'), 'confirm');
select pg_temp.check((select count(*) from list_distribution_cancel_work()) = 0, 'no work after confirm');
select pg_temp.as_role('admin');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000a1') = 'tally_cancelled', 'cancelled in Tally');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000a2') = 'posted', 'other collection still posted');

update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000a2';
alter table dist_collections disable trigger touch_dist_col;
select pg_temp.age('00000000-0000-0000-0000-0000000000a2');
alter table dist_collections enable trigger touch_dist_col;
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(reserve_distribution_cancel_send('00000000-0000-0000-0000-0000000000a2'), 'reserve second');
select pg_temp.check(report_distribution_cancel_review('00000000-0000-0000-0000-0000000000a2', 'not confirmed'), 'review after reserve');
select pg_temp.check((select count(*) from list_distribution_cancel_work()) = 0, 'failure after reserve waits for the Admin');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select posting_status || '/' || review_reason from distribution_collection_posting_status(array['00000000-0000-0000-0000-0000000000a2'::uuid])) = 'cancel_review/not confirmed', 'Admin sees the reason');
select pg_temp.check(complete_distribution_manual_cancel('00000000-0000-0000-0000-0000000000a2'), 'manual button still works');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000a2') = 'manual_complete', 'manual complete');
select pg_temp.check(not exists (select 1 from pg_proc p where p.proname in ('list_distribution_cancel_work', 'reserve_distribution_cancel_send',
  'confirm_distribution_cancel', 'report_distribution_cancel_review', 'guard_distribution_cancelled_voucher')
  and has_function_privilege('anon', p.oid, 'execute')), 'anon cannot call the new functions');
