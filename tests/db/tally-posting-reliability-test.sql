-- Checks schema_tally_posting_reliability_v1.sql (Phase G: G-02, G-04, G-05, G-06)
-- on a throw-away database (see tests/db/run.sh).
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.as_role(r text, uid text default '') returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', uid, false) $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;

insert into dist_parties values
  ('00000000-0000-0000-0000-000000000001', 'Party One'),
  ('00000000-0000-0000-0000-000000000002', 'Party Two');

update distribution_posting_settings
set eligible_from = '2026-11-20',
    automatic_enabled = true,
    automatic_cancel_enabled = true,
    automatic_correction_enabled = true,
    cashbank_enabled = true,
    cashbank_from_date = '2026-11-01',
    pilot_bridge_user_id = '00000000-0000-0000-0000-00000000000b';

-- ---------------------------------------------------------------------------
-- G-02: Cancel-while-reserved blocked; cancel-before-send + delete allowed.
-- ---------------------------------------------------------------------------
insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
  ('00000000-0000-0000-0000-000000000e01', '2026-12-03', '00000000-0000-0000-0000-000000000001', 1000, 'BBL-1001', 'pending', now()),
  ('00000000-0000-0000-0000-000000000e02', '2026-12-03', '00000000-0000-0000-0000-000000000001', 2000, 'BBL-1001', 'pending', now());
update dist_collections set status = 'approved', decided_at = now() where id::text like '%0e0_';

-- Reserve e01 (in-flight send, not yet verified).
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(reserve_distribution_collection_send('00000000-0000-0000-0000-000000000e01'), 'G-02: reserve e01');

-- G-02: Cancelling e01 while reserved & unverified must be refused so row is never wedged.
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-000000000e01'$$),
  'G-02: cancel while send_reserved_at is set and unverified is refused');

-- G-04: Post-reservation review reason is stored and surfaced to Admin.
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(report_distribution_posting_review('00000000-0000-0000-0000-000000000e01', 'Voucher not visible after reserve'),
  'G-04: report_distribution_posting_review persists post-reserve reason');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(
  (select posting_status = 'verification_pending' and review_reason = 'Voucher not visible after reserve'
   from public.distribution_collection_posting_status(array['00000000-0000-0000-0000-000000000e01'::uuid])),
  'G-04: Admin sees post-reserve review reason alongside verification_pending');

-- G-02: Never-sent collection (e02) can be cancelled and then deleted by Admin.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-000000000e02';
delete from dist_collections where id = '00000000-0000-0000-0000-000000000e02';
select pg_temp.check(not exists (select 1 from dist_collections where id = '00000000-0000-0000-0000-000000000e02'),
  'G-02: cancelled-before-send Distribution collection can be deleted');

-- ---------------------------------------------------------------------------
-- G-06: Cancel work excludes collections with a reserved correction;
--       Cash & Bank guard blocks approved->pending/hold and edits while reserved.
-- ---------------------------------------------------------------------------
insert into dist_collections (id, date, party_id, party, amount, account, status, decided_at, created_at) values
  ('00000000-0000-0000-0000-000000000e03', '2026-12-03', '00000000-0000-0000-0000-000000000001', 'Party One', 3000, 'BBL-1001', 'pending', null, now()),
  ('00000000-0000-0000-0000-000000000e04', '2026-11-10', null, 'Pre-Dist Party', 4000, 'BBL-1001', 'approved', now(), '2026-11-10');
update dist_collections set status = 'approved', decided_at = now() where id = '00000000-0000-0000-0000-000000000e03';
update distribution_posting_queue
set send_reserved_at = now(), verified_at = now(), tally_guid = 'g-e03', tally_voucher_number = '903', tally_master_id = '903', tally_alter_id = '1'
where collection_id = '00000000-0000-0000-0000-000000000e03';
insert into distribution_posting_correction_approvals
  (collection_id, previous_snapshot, approved_snapshot, tally_guid, tally_alter_id, approved_by, send_reserved_at)
values
  ('00000000-0000-0000-0000-000000000e03',
   '{"date":"2026-12-03","party_id":"00000000-0000-0000-0000-000000000001","amount":3000,"account":"BBL-1001"}',
   '{"date":"2026-12-03","party_id":"00000000-0000-0000-0000-000000000001","amount":3500,"account":"BBL-1001"}',
   'g-e03', '1', '00000000-0000-0000-0000-00000000000a', now());
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-000000000e03';
alter table public.dist_collections disable trigger touch_dist_col;
update public.dist_collections set updated_at = now() - interval '1 minute' where id = '00000000-0000-0000-0000-000000000e03';
alter table public.dist_collections enable trigger touch_dist_col;
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(not exists (
  select 1 from list_distribution_cancel_work() where collection_id = '00000000-0000-0000-0000-000000000e03'
), 'G-06: list_distribution_cancel_work excludes collection with reserved correction');

-- Pre-Distribution Cash & Bank row (e04): reserve send, then check pending/hold & edit blocked.
select pg_temp.check(reserve_cashbank_send('00000000-0000-0000-0000-000000000e04',
  '{"date":"2026-11-10","party_id":null,"amount":4000,"account":"BBL-1001"}'), 'G-06: reserve pre-dist Cash & Bank send');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'pending' where id = '00000000-0000-0000-0000-000000000e04'$$),
  'G-06: Cash & Bank reserved row cannot move back to pending');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'hold' where id = '00000000-0000-0000-0000-000000000e04'$$),
  'G-06: Cash & Bank reserved row cannot move to hold');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 4500 where id = '00000000-0000-0000-0000-000000000e04'$$),
  'G-06: Cash & Bank reserved unverified row cannot be edited');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(confirm_cashbank_send('00000000-0000-0000-0000-000000000e04', 'cb-e04', '7004', '1', '704'),
  'G-06: confirm pre-dist Cash & Bank send');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'pending' where id = '00000000-0000-0000-0000-000000000e04'$$),
  'G-06: Cash & Bank posted row cannot move back to pending');

-- ---------------------------------------------------------------------------
-- G-05: >105 review-flagged rows must NOT starve a newly approved row.
-- ---------------------------------------------------------------------------
do $$
declare
  i int;
  cid uuid;
begin
  for i in 1..105 loop
    cid := ('00000000-0000-0000-0000-000000001' || lpad(i::text, 3, '0'))::uuid;
    insert into public.dist_collections (id, date, party_id, amount, account, status, created_at)
    values (cid, '2026-12-01', '00000000-0000-0000-0000-000000000001', 100 + i, 'BBL-1001', 'pending', now() - interval '2 hours');
    update public.dist_collections set status = 'approved', decided_at = now() - interval '1 hour' where id = cid;
    update public.distribution_posting_queue set review_reason = 'Missing mapping', review_at = now() where collection_id = cid;
    -- Also seed >105 Cash & Bank review rows using older pre-Distribution dates.
    cid := ('00000000-0000-0000-0000-000000002' || lpad(i::text, 3, '0'))::uuid;
    insert into public.dist_collections (id, date, party_id, party, amount, account, status, decided_at, created_at)
    values (cid, '2026-11-02', null, 'Blocked CB ' || i, 200 + i, 'DBBL-999', 'approved', now() - interval '1 hour', '2026-11-02');
    insert into public.cashbank_posting_queue (collection_id, snapshot, review_reason, review_at)
    values (cid, jsonb_build_object('date','2026-11-02','party_id',null,'amount',200+i,'account','DBBL-999'), 'Missing ledger', now());
  end loop;
end $$;

-- Insert 1 brand-new Distribution approval and 1 brand-new Cash & Bank row.
insert into dist_collections (id, date, party_id, amount, account, status, created_at) values
  ('00000000-0000-0000-0000-000000009991', '2026-12-05', '00000000-0000-0000-0000-000000000002', 9999, 'BBL-1001', 'pending', now()),
  ('00000000-0000-0000-0000-000000009992', '2026-11-15', null, 8888, 'BBL-1001', 'approved', '2026-11-15');
update dist_collections set status = 'approved', decided_at = now() where id = '00000000-0000-0000-0000-000000009991';

select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(
  (select collection_id from list_distribution_posting_work() limit 1) = '00000000-0000-0000-0000-000000009991'::uuid,
  'G-05: fresh Distribution approval returned FIRST ahead of 105 review-blocked rows');
select pg_temp.check(
  (select collection_id from list_cashbank_posting_work() limit 1) = '00000000-0000-0000-0000-000000009992'::uuid,
  'G-05: fresh Cash & Bank row returned FIRST ahead of 105 review-blocked rows');
