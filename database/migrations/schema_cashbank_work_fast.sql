-- NABIAD: the Cash & Bank work list for the Bridge, same answer with far less reading.
--
-- Why: the Bridge asks list_cashbank_posting_work() every 5 seconds. For every collection since the Cash & Bank
-- start date it called cashbank_source_snapshot() again, once per use, although nearly all of them were finished
-- long ago. Measured 2026-12-30 (read-only): 22,203 buffer reads and 350 ms to answer "nothing to do", 59% of all
-- query time in the database, and growing with every collection.
--
-- What changes: only the body of list_cashbank_posting_work().
--   * "May this login process Cash & Bank?" is asked once, not per row. can_process_cashbank() needs
--     automatic_enabled, and with that switched on its answer does not depend on the collection. When the answer is
--     no, nothing else is read.
--   * The values a voucher must have are worked out in one joined read instead of one function call per collection.
-- Same columns, rows, order, limit of 100, owner rights and grants. The Bridge needs no update.
-- KEEP IN STEP: the "src" block repeats the rule of cashbank_source_snapshot(), and a change of
-- can_process_cashbank() that makes it depend on the collection must also change this function.
-- tests/db/cashbank-work-fast-test.sql compares both answers with the old function.
--
-- Needs schema_tally_posting_reliability_v1.sql. Changes no table and no row. Safe to run twice.
-- Run after a backup: select make_backup('manual');
-- Verify (read-only): select calls, mean_exec_time from pg_stat_statements where query like '%list_cashbank_posting_work%';
-- Rollback: run the "G-05 (Cash & Bank)" block of schema_tally_posting_reliability_v1.sql again.
begin;

create or replace function public.list_cashbank_posting_work()
returns table (collection_id uuid, kind text, snapshot jsonb, previous jsonb, party text,
               reserved boolean, tally_guid text, tally_master_id text,
               tally_voucher_number text, tally_alter_id text, claimed_guids text[])
language sql stable security definer set search_path = ''
as $$
  with src as (
    -- cashbank_source_snapshot() for every collection in scope, in one read
    select c.id,
           case
             when q.collection_id is null then jsonb_build_object(
               'date', c.date, 'party_id', c.party_id, 'amount', c.amount, 'account', c.account)
             when q.verified_at is not null then jsonb_build_object(
               'date', q.snapshot->'date', 'party_id', q.snapshot->'party_id',
               'amount', q.snapshot->'amount', 'account', q.snapshot->'account')
           end as snapshot
    from public.dist_collections c
    join public.distribution_posting_settings s on s.singleton
    left join public.distribution_posting_queue q on q.collection_id = c.id
    where c.status = 'approved' and c.date >= s.cashbank_from_date
      and nullif(btrim(c.account), '') is not null
      and not exists (select 1 from unnest(s.cashbank_skip_accounts) k
                      where lower(btrim(c.account)) like lower(k) || '%')
  )
  select w.collection_id, w.kind, w.snapshot, w.previous, coalesce(p.name, c.party), w.reserved,
         w.tally_guid, w.tally_master_id, w.tally_voucher_number, w.tally_alter_id,
         coalesce((select array_agg(x.tally_guid) from public.cashbank_posting_queue x
                   where x.tally_guid is not null and x.snapshot->>'date' = w.snapshot->>'date'), '{}')
  from (
    -- New vouchers (and a reserved one whose read-back did not finish).
    select c.id as collection_id, 'post'::text as kind,
           case when b.send_reserved_at is not null then b.snapshot else src.snapshot end as snapshot,
           null::jsonb as previous, b.send_reserved_at is not null as reserved,
           null::text as tally_guid, null::text as tally_master_id,
           null::text as tally_voucher_number, null::text as tally_alter_id,
           (b.review_reason is not null) as has_review,
           c.date as sort_date, c.created_at as sort_at
    from src
    join public.dist_collections c on c.id = src.id
    left join public.cashbank_posting_queue b on b.collection_id = src.id
    where b.verified_at is null and src.snapshot is not null
      and (b.collection_id is null or b.send_reserved_at is null or b.review_reason is null)
    union all
    -- The values changed: alter the same voucher (never a matched hand entry).
    select b.collection_id, 'correct',
           case when b.correction_reserved_at is not null then b.correction_snapshot else src.snapshot end,
           b.snapshot, b.correction_reserved_at is not null,
           b.tally_guid, b.tally_master_id, b.tally_voucher_number, b.tally_alter_id,
           (b.correction_review_reason is not null) as has_review,
           c.date, c.updated_at
    from public.cashbank_posting_queue b
    join public.dist_collections c on c.id = b.collection_id
    left join src on src.id = b.collection_id
    where b.verified_at is not null and not b.matched_manual and c.status = 'approved'
      and b.cancel_reserved_at is null and b.tally_cancelled_at is null and b.manual_completed_at is null
      and (b.correction_reserved_at is not null
           or (src.snapshot is not null and src.snapshot is distinct from b.snapshot))
      and (b.correction_reserved_at is null or b.correction_review_reason is null)
    union all
    -- The collection was cancelled: cancel the voucher (10 seconds after Cancel).
    select b.collection_id, 'cancel', b.snapshot, null, b.cancel_reserved_at is not null,
           b.tally_guid, b.tally_master_id, b.tally_voucher_number, b.tally_alter_id,
           (b.cancel_review_reason is not null) as has_review,
           c.date, c.updated_at
    from public.cashbank_posting_queue b
    join public.dist_collections c on c.id = b.collection_id
    where b.verified_at is not null and not b.matched_manual and c.status = 'cancelled'
      and b.correction_reserved_at is null
      and b.tally_cancelled_at is null and b.manual_completed_at is null
      and (b.cancel_reserved_at is null or b.cancel_review_reason is null)
      and c.updated_at < clock_timestamp() - interval '10 seconds'
  ) w
  join public.dist_collections c on c.id = w.collection_id
  left join public.dist_parties p on p.id = c.party_id
  where (select public.can_process_cashbank(null))   -- asked once; see the header
  order by w.has_review, w.sort_date, w.sort_at, w.collection_id
  limit 100;
$$;

revoke all on function public.list_cashbank_posting_work() from public, anon, authenticated;
grant execute on function public.list_cashbank_posting_work() to authenticated;

commit;
