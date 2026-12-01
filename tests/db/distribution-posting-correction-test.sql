-- Checks schema_distribution_posting_correction_auto.sql on a throw-away database (see tests/db/run.sh).
-- Runs after distribution-posting-cancel-test.sql in the same database.
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.as_role(r text, uid text default '') returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', uid, false) $$;
create function pg_temp.st(cid text) returns text language sql as $$
  select posting_status from public.distribution_collection_posting_status(array[cid::uuid]) $$;
create function pg_temp.why(cid text) returns text language sql as $$
  select review_reason from public.distribution_collection_posting_status(array[cid::uuid]) $$;
create function pg_temp.approve(cid text) returns uuid language sql as $$
  select public.approve_distribution_posting_correction(cid::uuid, p.after, p.alter_id)
  from (select x->'after' as after, x->>'alter_id' as alter_id
        from public.preview_distribution_posting_correction(cid::uuid) x) p $$;

select pg_temp.as_role('');
insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
 ('00000000-0000-0000-0000-0000000000b1', '2026-11-30', '00000000-0000-0000-0000-000000000001', 15, 'X-1', 'pending', '2026-11-30'),
 ('00000000-0000-0000-0000-0000000000b2', '2026-11-30', '00000000-0000-0000-0000-000000000001', 25, 'X-1', 'pending', '2026-11-30');
update dist_collections set status = 'approved', decided_at = now() where id::text like '%0b_';
update distribution_posting_queue set send_reserved_at = now(), verified_at = now(),
  tally_guid = 'g-' || right(collection_id::text, 2), tally_voucher_number = '2' || right(collection_id::text, 2),
  tally_master_id = '8' || right(collection_id::text, 1), tally_alter_id = '50'
where collection_id::text like '%0b_';

-- The cancel wait is now 10 seconds.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000b2';
alter table dist_collections disable trigger touch_dist_col;
update dist_collections set updated_at = now() - interval '11 seconds' where id = '00000000-0000-0000-0000-0000000000b2';
alter table dist_collections enable trigger touch_dist_col;
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(exists (select 1 from list_distribution_cancel_work() where collection_id = '00000000-0000-0000-0000-0000000000b2'),
  'cancel offered to the Bridge 10 seconds after Cancel');
update dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000b2';

select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'posted', 'unchanged: posted');
update dist_collections set amount = 16, account = 'X-2' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'correction_needed', 'edited: correction needed');

select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 0, 'no work before the Admin approves');

select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.approve('00000000-0000-0000-0000-0000000000b1') is not null, 'Admin approves the preview');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'correction_queued', 'approved: correction queued');

select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 0, 'switch off: no Bridge work');
update distribution_posting_settings set automatic_correction_enabled = true;
select pg_temp.check((select array_agg(collection_id::text) from list_distribution_correction_work()) = array['00000000-0000-0000-0000-0000000000b1'],
  'switch on: approved correction offered');
select pg_temp.as_role('user', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 0, 'other users see no work');

-- An edit after the approval makes the approval stale: not offered, Admin must approve again.
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
update dist_collections set amount = 17 where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'correction_needed', 'edited again: approval no longer applies');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 0, 'stale approval is not offered');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.approve('00000000-0000-0000-0000-0000000000b1') is not null, 'Admin approves the new values');

select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
create temp table w as select * from list_distribution_correction_work();
select pg_temp.check((select count(*) from w) = 1 and not (select reserved from w), 'one fresh approval offered');
select pg_temp.check(report_distribution_correction_review('00000000-0000-0000-0000-0000000000b1', (select approval_id from w), 'company closed'),
  'review before reserve recorded');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 1, 'failure before reserve is retried');
select pg_temp.check(reserve_distribution_correction_send('00000000-0000-0000-0000-0000000000b1', (select approval_id from w)), 'reserve once');
select pg_temp.check(not reserve_distribution_correction_send('00000000-0000-0000-0000-0000000000b1', (select approval_id from w)), 'never reserve twice');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'correction_pending', 'reserved: earlier reason cleared, correction pending');

-- Simulate the Bridge reading back the altered voucher (new Alter ID).
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(not confirm_distribution_correction_send('00000000-0000-0000-0000-0000000000b1', (select approval_id from w),
  'g-b1', '81', '2b1', '50'), 'confirm needs a new Alter ID');
select pg_temp.check(confirm_distribution_correction_send('00000000-0000-0000-0000-0000000000b1', (select approval_id from w),
  'g-b1', '81', '2b1', '51'), 'confirm the Tally revision');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 0, 'no work after confirm');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'posted', 'confirmed: posted with the new values');
select pg_temp.check((select (snapshot->>'amount')::numeric = 17 and snapshot->>'account' = 'X-2' from distribution_posting_queue
  where collection_id = '00000000-0000-0000-0000-0000000000b1'), 'posted snapshot holds the corrected values');

-- A failure after the reservation waits for the Admin and shows the reason.
update dist_collections set amount = 18 where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check(pg_temp.approve('00000000-0000-0000-0000-0000000000b1') is not null, 'approve a second correction');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
drop table w;
create temp table w as select * from list_distribution_correction_work();
select pg_temp.check(reserve_distribution_correction_send('00000000-0000-0000-0000-0000000000b1', (select approval_id from w)), 'reserve second correction');
select pg_temp.check(report_distribution_correction_review('00000000-0000-0000-0000-0000000000b1', (select approval_id from w), 'not confirmed'),
  'review after reserve');
select pg_temp.check((select count(*) from list_distribution_correction_work()) = 0, 'failure after reserve is not resent');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b1') = 'correction_review'
  and pg_temp.why('00000000-0000-0000-0000-0000000000b1') = 'not confirmed', 'Admin sees the correction reason');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000b2') = 'posted', 'other collection still posted');
select pg_temp.as_role('user', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check(not report_distribution_correction_review('00000000-0000-0000-0000-0000000000b1', (select approval_id from w), 'x'),
  'other users cannot report');
select pg_temp.check(not exists (select 1 from pg_proc p where p.proname in ('list_distribution_correction_work',
  'report_distribution_correction_review') and has_function_privilege('anon', p.oid, 'execute')), 'not callable by anon');
