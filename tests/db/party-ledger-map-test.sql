-- Checks schema_distribution_party_ledger_map.sql on the throw-away database of the Phase G checks (see tests/db/run.sh):
-- a new party's collection stuck with "A distinct Distribution party ledger mapping is required" can be mapped,
-- edited, approved again and deleted; posted rows keep their locks.
\set ON_ERROR_STOP 1
\o /dev/null
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'PASS: %', what; end $$;
create function pg_temp.as_role(r text, uid text default '') returns void language sql as $$
  select set_config('t.role', r, false), set_config('t.uid', uid, false) $$;
create function pg_temp.refused(stmt text) returns boolean language plpgsql as $$
begin execute stmt; return false; exception when others then return true; end $$;
create function pg_temp.st(id text) returns text language sql as $$
  select posting_status from public.distribution_collection_posting_status(array[id::uuid]) $$;
create function pg_temp.snap_ok(id text) returns boolean language sql as $$
  select q.snapshot = jsonb_build_object('id', c.id, 'date', c.date, 'party_id', c.party_id, 'amount', c.amount,
           'account', c.account, 'created_at', c.created_at, 'approved_at', c.decided_at)
  from public.distribution_posting_queue q join public.dist_collections c on c.id = q.collection_id where c.id = id::uuid $$;

select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
insert into dist_parties values
  ('00000000-0000-0000-0000-0000000000f1', 'New Party-Hemayetpur'),
  ('00000000-0000-0000-0000-0000000000f2', 'Second Party'),
  ('00000000-0000-0000-0000-0000000000f3', 'Twin Party');
insert into tally_ledgers (company, name, parent) values
  ('Nabiad Distribution Ltd.', 'New Party-Hemayetpur', 'RSM-Savar'),
  ('Nabiad Distribution Ltd.', 'Second Party Ledger', 'RSM-Savar'),
  ('Nabiad Distribution Ltd.', 'Twin Party', 'RSM-Savar'),
  ('Nabiad Distribution Ltd.', 'TWIN PARTY', 'RSM-Savar'),
  ('Nabiad Distribution Ltd.', 'Nabiad-Cash & Bank', 'Bank Accounts'),
  ('Other Company', 'Second Party', 'Sundry Debtors');

-- Ledger lookup: exact name, never ambiguous, only for the Bridge and the Admin.
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(distribution_party_ledger_for('00000000-0000-0000-0000-0000000000f1') = 'New Party-Hemayetpur', 'Bridge gets the ledger with the party''s exact name');
select pg_temp.check(distribution_party_ledger_for('00000000-0000-0000-0000-0000000000f2') is null, 'no ledger of that name in Distribution: none (another company does not count)');
select pg_temp.check(distribution_party_ledger_for('00000000-0000-0000-0000-0000000000f3') is null, 'two ledgers differing only by case: none, never a guess');
select pg_temp.as_role('staff', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check(distribution_party_ledger_for('00000000-0000-0000-0000-0000000000f1') is null, 'staff cannot read the mapping');
select pg_temp.check(pg_temp.refused($$select set_distribution_party_ledger('00000000-0000-0000-0000-0000000000f2', 'Second Party Ledger')$$), 'staff cannot map');

-- The stuck case: approved, the Bridge reports the missing mapping, then Cancel / Pending / Approve again.
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
insert into dist_collections (id, date, party_id, party, amount, account, status, created_at) values
  ('00000000-0000-0000-0000-000000000f01', '2026-12-20', '00000000-0000-0000-0000-0000000000f2', 'Second Party', 60000, 'BBL-1001', 'pending', now()),
  ('00000000-0000-0000-0000-000000000f02', '2026-12-20', '00000000-0000-0000-0000-0000000000f2', 'Second Party', 60000, 'BBL-1001', 'pending', now());
update dist_collections set status = 'approved', decided_at = clock_timestamp() where id::text like '%0f0_';
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select report_distribution_posting_review(id, 'A distinct Distribution party ledger mapping is required')
from dist_collections where id::text like '%0f0_';
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f01') = 'review', 'approved row with the reason shows review');

-- Edit of a never-sent row is allowed (was refused) and the snapshot follows it.
update dist_collections set amount = 65000 where id = '00000000-0000-0000-0000-000000000f01';
select pg_temp.check((select amount = 65000 from dist_collections where id = '00000000-0000-0000-0000-000000000f01'), 'never-sent approved row can be edited');
select pg_temp.check(pg_temp.snap_ok('00000000-0000-0000-0000-000000000f01'), 'queue snapshot follows the edit');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f01') = 'queued', 'edit clears the old review reason');

-- Cancel -> Pending -> Approve again: the new approval replaces the stale snapshot.
update dist_collections set status = 'cancelled', decided_at = clock_timestamp() where id = '00000000-0000-0000-0000-000000000f02';
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f02') = 'idle', 'cancelled never-sent row: idle, no review chip');
update dist_collections set status = 'pending', decided_at = null where id = '00000000-0000-0000-0000-000000000f02';
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f02') = 'idle', 'pending never-sent row: idle');
update dist_collections set party_id = '00000000-0000-0000-0000-0000000000f1', party = 'New Party-Hemayetpur' where id = '00000000-0000-0000-0000-000000000f02';
update dist_collections set status = 'approved', decided_at = clock_timestamp() where id = '00000000-0000-0000-0000-000000000f02';
select pg_temp.check(pg_temp.snap_ok('00000000-0000-0000-0000-000000000f02'), 'approving again refreshes the queued snapshot');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f02') = 'queued', 'approving again clears the review reason');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(reserve_distribution_collection_send('00000000-0000-0000-0000-000000000f02'), 're-approved collection can now be reserved by the Bridge');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 1 where id = '00000000-0000-0000-0000-000000000f02'$$), 'reserved, unverified row: edit still refused');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-000000000f02'$$), 'reserved, unverified row: cancel still refused');

-- The Admin maps a party whose ledger has another name; the waiting collection is tried again.
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select report_distribution_posting_review('00000000-0000-0000-0000-000000000f01', 'A distinct Distribution party ledger mapping is required');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$select set_distribution_party_ledger('00000000-0000-0000-0000-0000000000f2', 'No Such Ledger')$$), 'unknown ledger refused');
select pg_temp.check(pg_temp.refused($$select set_distribution_party_ledger('00000000-0000-0000-0000-0000000000f2', 'Nabiad-Cash & Bank')$$), 'the debit ledger is refused');
select pg_temp.check(set_distribution_party_ledger('00000000-0000-0000-0000-0000000000f2', ' second party ledger ') = 'Second Party Ledger', 'Admin maps (Tally spelling kept)');
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f01') = 'queued', 'mapping clears the review reason of the waiting collection');
select pg_temp.check((select count(*) = 4 and bool_and(name <> 'Nabiad-Cash & Bank') from distribution_party_ledger_choices('00000000-0000-0000-0000-0000000000f2') where name ilike '%party%'), 'choices list Distribution ledgers only, without the debit ledger');
select pg_temp.check(pg_temp.refused($$select set_distribution_party_ledger('00000000-0000-0000-0000-0000000000f1', 'Second Party Ledger')$$), 'one ledger cannot be mapped to two parties');
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
select pg_temp.check(distribution_party_ledger_for('00000000-0000-0000-0000-0000000000f2') = 'Second Party Ledger', 'Bridge gets the Admin''s choice');
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(set_distribution_party_ledger('00000000-0000-0000-0000-0000000000f2', '') is null, 'empty choice removes the mapping');

-- Cancelled never-sent row can be deleted.
update dist_collections set status = 'cancelled' where id = '00000000-0000-0000-0000-000000000f01';
delete from dist_collections where id = '00000000-0000-0000-0000-000000000f01';
select pg_temp.check(not exists (select 1 from dist_collections where id = '00000000-0000-0000-0000-000000000f01'), 'cancelled never-sent row can be deleted');

-- Posted rows: unchanged rules (Admin edit -> correction_needed; Pending refused).
select pg_temp.as_role('bridge', '00000000-0000-0000-0000-00000000000b');
update distribution_posting_queue set verified_at = now(), tally_guid = 'g-f02', tally_voucher_number = '9902', tally_master_id = '9902', tally_alter_id = '1'
where collection_id = '00000000-0000-0000-0000-000000000f02';
select pg_temp.as_role('admin', '00000000-0000-0000-0000-00000000000a');
select pg_temp.check(pg_temp.refused($$update dist_collections set status = 'pending' where id = '00000000-0000-0000-0000-000000000f02'$$), 'posted row cannot go back to Pending');
update dist_collections set amount = 61000 where id = '00000000-0000-0000-0000-000000000f02';
select pg_temp.check(pg_temp.st('00000000-0000-0000-0000-000000000f02') = 'correction_needed', 'posted row edit still needs the Tally update approval');
select pg_temp.check((select (snapshot->>'amount')::numeric = 60000 from distribution_posting_queue where collection_id = '00000000-0000-0000-0000-000000000f02'), 'posted snapshot is never rewritten by an edit');
select pg_temp.as_role('staff', '00000000-0000-0000-0000-00000000000c');
select pg_temp.check(pg_temp.refused($$update dist_collections set amount = 62000 where id = '00000000-0000-0000-0000-000000000f02'$$), 'staff still cannot edit a posted row');
