-- Checks schema_cashbank_collection_posting.sql on a throw-away database (see tests/db/run.sh).
-- Own database: supabase-stub + all Distribution posting migrations + this one.
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.as_role(r text, uid text default '') returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', uid, false) $$;
create function pg_temp.st(cid text) returns text language sql as $$
  select posting_status from public.cashbank_collection_posting_status(array[cid::uuid]) $$;
create function pg_temp.why(cid text) returns text language sql as $$
  select review_reason from public.cashbank_collection_posting_status(array[cid::uuid]) $$;
create function pg_temp.work(cid text, k text) returns jsonb language sql as $$
  select to_jsonb(w) from public.list_cashbank_posting_work() w where w.collection_id = cid::uuid and w.kind = k $$;
create function pg_temp.age(cid text) returns void language plpgsql as $$
begin
  alter table public.dist_collections disable trigger touch_dist_col;
  update public.dist_collections set updated_at = now() - interval '1 minute' where id = cid::uuid;
  alter table public.dist_collections enable trigger touch_dist_col;
end $$;
create function pg_temp.raises(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

-- c1: posted to Distribution before Cash & Bank was switched on (never mirrored).
-- c2..c5: approved after the switch.
insert into dist_parties values ('00000000-0000-0000-0000-000000000001', 'Party One'), ('00000000-0000-0000-0000-000000000002', 'Party Two');
update distribution_posting_settings set eligible_from = '2026-01-01', automatic_enabled = true,
  pilot_bridge_user_id = '00000000-0000-0000-0000-00000000000b';
insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
 ('00000000-0000-0000-0000-0000000000c1', '2026-12-01', '00000000-0000-0000-0000-000000000001', 100, 'BBL-1001', 'pending', '2026-12-01');
update dist_collections set status = 'approved', decided_at = now();
update distribution_posting_queue set queued_at = now() - interval '1 hour';

select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from list_cashbank_posting_work()) = 0, 'switch off: no work');
update distribution_posting_settings set cashbank_enabled = true, cashbank_eligible_from = now() - interval '1 minute';

insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
 ('00000000-0000-0000-0000-0000000000c2', '2026-12-02', '00000000-0000-0000-0000-000000000001', 250000, 'BBL-1001', 'pending', now()),
 ('00000000-0000-0000-0000-0000000000c3', '2026-12-02', '00000000-0000-0000-0000-000000000002', 49000, 'IBBL-35217', 'pending', now()),
 ('00000000-0000-0000-0000-0000000000c4', '2026-12-02', '00000000-0000-0000-0000-000000000002', 500, 'Cash', 'pending', now()),
 ('00000000-0000-0000-0000-0000000000c5', '2026-12-02', '00000000-0000-0000-0000-000000000002', 700, 'DBBL-017', 'pending', now());
update dist_collections set status = 'approved', decided_at = now() where id::text ~ 'c[2-5]$';

select pg_temp.check((select count(*) from list_cashbank_posting_work()) = 0, 'nothing before the Distribution voucher is verified');
update distribution_posting_queue set send_reserved_at = now(), verified_at = now(),
  tally_guid = 'g-' || right(collection_id::text, 2), tally_voucher_number = '3' || right(collection_id::text, 2),
  tally_master_id = '7' || right(collection_id::text, 1), tally_alter_id = '10';

select pg_temp.check((select array_agg(collection_id::text order by collection_id) from list_cashbank_posting_work() where kind = 'post')
  = array['00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c3',
          '00000000-0000-0000-0000-0000000000c4', '00000000-0000-0000-0000-0000000000c5'],
  'verified + approved after the switch: offered; older collection never');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'post')->>'party' = 'Party One', 'party name for the narration');
select pg_temp.as_role('user', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check((select count(*) from list_cashbank_posting_work()) = 0, 'other users see no work');
select pg_temp.check(not reserve_cashbank_send('00000000-0000-0000-0000-0000000000c2',
  '{"date":"2026-12-02","party_id":"00000000-0000-0000-0000-000000000001","amount":250000,"account":"BBL-1001"}'), 'other users cannot reserve');

select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c2') = 'queued', 'admin: queued');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c1') is null, 'admin: old collection has no Cash & Bank state');

-- c4: no bank mapping. Reported, retried, never reserved.
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(report_cashbank_review('00000000-0000-0000-0000-0000000000c4', 'post', 'No Cash & Bank ledger for account Cash'), 'review before reserve recorded');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c4', 'post') is not null, 'failure before reserve is retried');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c4') = 'review' and pg_temp.why('00000000-0000-0000-0000-0000000000c4') like 'No Cash%', 'admin sees the reason');

-- c2: reserve with the wrong values is refused; right values reserve once.
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(not reserve_cashbank_send('00000000-0000-0000-0000-0000000000c2',
  '{"date":"2026-12-02","party_id":"00000000-0000-0000-0000-000000000001","amount":1,"account":"BBL-1001"}'), 'different values refused');
select pg_temp.check(reserve_cashbank_send('00000000-0000-0000-0000-0000000000c2',
  (pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'post')->'snapshot')), 'reserve once');
select pg_temp.check(not reserve_cashbank_send('00000000-0000-0000-0000-0000000000c2',
  (select snapshot from cashbank_posting_queue where collection_id = '00000000-0000-0000-0000-0000000000c2')), 'never reserve twice');
select pg_temp.check((pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'post')->>'reserved')::boolean, 'reserved row offered for read-back');
select pg_temp.check(confirm_cashbank_send('00000000-0000-0000-0000-0000000000c2', 'cb-c2', '5210', '20', '902'), 'confirm');
select pg_temp.check(confirm_cashbank_send('00000000-0000-0000-0000-0000000000c2', 'cb-c2', '5210', '20', '902'), 'repeat confirm is harmless');
select pg_temp.check(not confirm_cashbank_send('00000000-0000-0000-0000-0000000000c2', 'cb-other', '5211', '20', '902'), 'different voucher refused');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'post') is null, 'posted: no more work');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c2') = 'posted', 'admin: posted');

-- c3: reserved, then the Bridge could not read it back: waits for the Admin.
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(reserve_cashbank_send('00000000-0000-0000-0000-0000000000c3',
  (pg_temp.work('00000000-0000-0000-0000-0000000000c3', 'post')->'snapshot')), 'c3 reserved');
select pg_temp.check(report_cashbank_review('00000000-0000-0000-0000-0000000000c3', 'post', 'not visible'), 'c3 review');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c3', 'post') is null, 'reserved + review: not resent');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c3') = 'review', 'admin: review');

-- c2 correction: the collection is edited, but nothing happens until the Distribution voucher is corrected.
update dist_collections set amount = 260000, account = 'IBBL-203' where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct') is null, 'edit not yet in Distribution: no mirror work');
-- Simulate the confirmed Distribution correction.
update distribution_posting_queue set snapshot = snapshot || '{"amount":260000,"account":"IBBL-203"}', tally_alter_id = '11'
where collection_id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct')->'snapshot'->>'account' = 'IBBL-203'
  and pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct')->'previous'->>'account' = 'BBL-1001', 'correction offered with before/after');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c2') = 'correction_queued', 'admin: correction queued');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(not reserve_cashbank_correction('00000000-0000-0000-0000-0000000000c2',
  pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct')->'snapshot', '19'), 'wrong Alter ID refused');
select pg_temp.check(reserve_cashbank_correction('00000000-0000-0000-0000-0000000000c2',
  pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct')->'snapshot', '20'), 'correction reserved');
select pg_temp.check(not reserve_cashbank_correction('00000000-0000-0000-0000-0000000000c2',
  pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct')->'snapshot', '20'), 'correction never reserved twice');
select pg_temp.check(pg_temp.raises($$delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c2'$$), 'delete refused');
select pg_temp.check(not confirm_cashbank_correction('00000000-0000-0000-0000-0000000000c2', 'cb-c2', '902', '5210', '20'), 'same Alter ID is not a confirmation');
select pg_temp.check(confirm_cashbank_correction('00000000-0000-0000-0000-0000000000c2', 'cb-c2', '902', '5210', '21'), 'correction confirmed');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'correct') is null, 'corrected: no more work');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c2') = 'posted', 'admin: posted again');

-- c2 cancel: offered 10 seconds after Cancel, reserved once, confirmed; then delete allowed, re-approve refused.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'cancel') is null, 'cancel waits 10 seconds');
select pg_temp.age('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'cancel')->>'tally_guid' = 'cb-c2', 'cancel offered');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c2', 'post') is null, 'cancelled: never posted again');
select pg_temp.check(reserve_cashbank_cancel('00000000-0000-0000-0000-0000000000c2'), 'cancel reserved');
select pg_temp.check(not reserve_cashbank_cancel('00000000-0000-0000-0000-0000000000c2'), 'cancel never reserved twice');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c2') = 'cancel_pending', 'admin: cancel pending');
select pg_temp.check(pg_temp.raises($$update dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000c2'$$), 're-approve refused');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(confirm_cashbank_cancel('00000000-0000-0000-0000-0000000000c2', 'cb-c2'), 'cancel confirmed');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c2') = 'tally_cancelled', 'admin: cancelled in Tally');
-- Distribution voucher of c2 is still active here, so the Distribution lock alone must still refuse the delete.
select pg_temp.check(pg_temp.raises($$delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c2'$$), 'Distribution lock still applies');
update distribution_posting_queue set tally_cancelled_at = now() where collection_id = '00000000-0000-0000-0000-0000000000c2';
delete from dist_collections where id = '00000000-0000-0000-0000-0000000000c2';
select pg_temp.check(not exists (select 1 from dist_collections where id = '00000000-0000-0000-0000-0000000000c2'), 'delete allowed once both vouchers are cancelled');

-- c3 (reserved, never confirmed) cancelled: Admin marks the manual step complete.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000c3';
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c3') = 'manual_pending', 'unconfirmed mirror + cancelled: manual');
select pg_temp.as_role('user', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check(not complete_cashbank_manual('00000000-0000-0000-0000-0000000000c3'), 'only Admin completes');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(complete_cashbank_manual('00000000-0000-0000-0000-0000000000c3'), 'Admin completes');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c3') = 'manual_complete', 'admin: manual complete');

-- c5: cancelled before its mirror was sent: nothing to do, no state, guard does not block undo.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-0000000000c5';
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(pg_temp.work('00000000-0000-0000-0000-0000000000c5', 'post') is null, 'cancelled before mirror: not posted');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-0000000000c5') is null, 'cancelled before mirror: no state');
update dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000c5';
select pg_temp.check((select status from dist_collections where id = '00000000-0000-0000-0000-0000000000c5') = 'approved', 'undo Cancel still works');

-- Switch off: no work, no reservations.
update distribution_posting_settings set cashbank_enabled = false;
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check((select count(*) from list_cashbank_posting_work()) = 0, 'switch off again: no work');
select pg_temp.check(not reserve_cashbank_send('00000000-0000-0000-0000-0000000000c5',
  '{"date":"2026-12-02","party_id":"00000000-0000-0000-0000-000000000002","amount":700,"account":"DBBL-017"}'), 'switch off: no reservation');
select pg_temp.check(not has_table_privilege('authenticated', 'public.cashbank_posting_queue', 'select'), 'table not readable by the API');
