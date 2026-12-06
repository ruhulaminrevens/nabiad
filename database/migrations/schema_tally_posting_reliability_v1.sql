-- TallyPrime posting queue & state-transition reliability hardening (Phase G).
-- Follow-up to schema_distribution_posted_lock.sql and schema_cashbank_collection_posting.sql.
--
-- Scope (backward-compatible, idempotent, zero impact on existing Tally vouchers):
--   G-02: Prevent cancelling a Distribution collection while send_reserved_at IS NOT NULL and
--         verified_at IS NULL (in-flight / unconfirmed send would otherwise be wedged permanently).
--         Allow deleting a cancelled Distribution collection that was never sent (send_reserved_at IS NULL).
--   G-04: Persist post-reservation Distribution posting review reasons (do not silently drop them
--         when send_reserved_at IS NOT NULL) and surface them to Admin in distribution_collection_posting_status.
--   G-05: Prioritize unreviewed items (review_reason IS NULL) ahead of review-blocked rows in
--         list_distribution_posting_work() and list_cashbank_posting_work() so >100 review rows
--         cannot starve newly approved collections.
--   G-06: Mirror approved->pending/hold and in-flight edit guards into guard_cashbank_posted_collection()
--         for pre-Distribution rows, and exclude collections with reserved corrections from
--         list_distribution_cancel_work().
--
-- Preflight check (verified automatically inside this migration):
--   Requires public.dist_collections, public.distribution_posting_queue,
--   public.distribution_posting_correction_approvals, public.distribution_posting_settings,
--   and public.cashbank_posting_queue.
--
-- Rollback strategy:
--   Re-apply schema_distribution_posted_lock.sql, schema_distribution_posting_automatic.sql,
--   schema_distribution_posting_review.sql, schema_distribution_posting_correction_auto.sql,
--   and schema_cashbank_collection_posting.sql in manifest order. No table columns are added or dropped.
begin;

do $$
begin
  if to_regclass('public.dist_collections') is null
     or to_regclass('public.distribution_posting_queue') is null
     or to_regclass('public.distribution_posting_correction_approvals') is null
     or to_regclass('public.distribution_posting_settings') is null
     or to_regclass('public.cashbank_posting_queue') is null then
    raise exception 'Preflight failed: prerequisite Distribution and Cash & Bank posting tables must exist first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- G-02: Guard Distribution collections against wedged cancel-while-reserved,
-- and allow Admin deletion of a cancelled row that was never sent to Tally.
-- ---------------------------------------------------------------------------
create or replace function public.guard_distribution_posted_collection()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  posting public.distribution_posting_queue;
begin
  -- Owner maintenance only: a direct database session (no API request) that asks for it.
  if coalesce(current_setting('request.jwt.claims', true), '') = ''
     and current_setting('nabiad.allow_posted_change', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  select * into posting from public.distribution_posting_queue where collection_id = old.id;
  if not found then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'cancelled' and (
      posting.send_reserved_at is null
      or (posting.verified_at is not null
          and (posting.tally_cancelled_at is not null or posting.manual_completed_at is not null))
    ) then
      return old;
    end if;
    raise exception 'এই collection Tally posting-এ আছে, তাই মুছে ফেলা যাবে না। আগে Cancel করুন; Tally voucher বাতিল হলে বা হাতে ব্যবস্থা সম্পন্ন হলে Admin মুছতে পারবেন। / This collection is in Tally posting, so it cannot be deleted. Cancel it first; an Admin can delete it once the Tally voucher is cancelled or the manual Tally step is complete.'
      using errcode = 'P0001';
  end if;

  if old.status = 'approved' and new.status not in ('approved', 'cancelled') then
    raise exception 'এই collection Tally posting-এ আছে, তাই Pending বা Hold-এ ফেরানো যাবে না। Cancel ব্যবহার করুন। / This collection is in Tally posting, so it cannot go back to Pending or Hold. Use Cancel instead.'
      using errcode = 'P0001';
  end if;

  if old.status = 'approved' and new.status = 'cancelled'
     and posting.send_reserved_at is not null and posting.verified_at is null then
    raise exception 'এই collection এখন Tally-তে পাঠানো হচ্ছে (যাচাই বাকি)। Tally-তে নিশ্চিত হলে তারপর Cancel করুন। / This collection is being sent to Tally (verification pending). Wait until Tally confirms it before cancelling.'
      using errcode = 'P0001';
  end if;

  if (new.date, new.party_id, new.amount, new.account)
     is not distinct from (old.date, old.party_id, old.amount, old.account) then
    return new;
  end if;

  if posting.verified_at is null then
    raise exception 'এই collection এখন Tally-তে যাচ্ছে। Tally-তে post হওয়ার পর এডিট করুন। / This collection is being sent to Tally. Edit it after Tally has posted it.'
      using errcode = 'P0001';
  end if;
  if old.status <> 'approved' or new.status <> 'approved' then
    raise exception 'এই collection-এর Tally voucher বাতিল হয়েছে বা হচ্ছে, তাই তারিখ, পার্টি, টাকা ও account বদলানো যাবে না। নতুন collection দিন। / The Tally voucher of this collection is cancelled or being cancelled, so its date, party, amount and account cannot change. Enter a new collection instead.'
      using errcode = 'P0001';
  end if;
  if public.my_role() is distinct from 'admin' then
    raise exception 'Tally-তে post হওয়া collection শুধু Admin এডিট করতে পারেন। / Only an Admin can edit a collection that is posted to Tally.'
      using errcode = '42501';
  end if;
  if new.party_id is null then
    raise exception 'Tally-তে post হওয়া collection-এ তালিকা থেকে পার্টি দিতে হবে। / A collection posted to Tally needs a party from the list.'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.distribution_posting_correction_approvals a
    where a.collection_id = posting.collection_id and a.tally_guid = posting.tally_guid
      and a.tally_alter_id = posting.tally_alter_id and a.send_reserved_at is not null
  ) then
    raise exception 'এই collection-এর Tally আপডেট চলছে বা Admin-এর Tally যাচাইয়ের অপেক্ষায় আছে। তারপর এডিট করুন। / The Tally update of this collection is in progress or waiting for the Admin''s check in Tally. Edit it after that.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_distribution_posted_collection() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- G-05: Prevent queue starvation when >100 rows wait for review.
-- Fresh (unreviewed) rows are always returned ahead of review-flagged rows.
-- ---------------------------------------------------------------------------
create or replace function public.list_distribution_posting_work()
returns table (collection_id uuid)
language sql stable security definer set search_path = ''
as $$
  select q.collection_id
  from public.distribution_posting_queue q
  join public.dist_collections c on c.id = q.collection_id
  join public.distribution_posting_settings s on s.singleton
  where s.automatic_enabled
    and public.can_process_distribution_pilot(q.collection_id)
    and q.verified_at is null and c.status = 'approved'
    and c.created_at >= s.eligible_from
  order by (q.review_reason is not null), q.queued_at, q.collection_id
  limit 100;
$$;

revoke all on function public.list_distribution_posting_work() from public, anon, authenticated;
grant execute on function public.list_distribution_posting_work() to authenticated;

-- ---------------------------------------------------------------------------
-- G-04: Persist and display post-reservation review reasons for Distribution.
-- ---------------------------------------------------------------------------
create or replace function public.report_distribution_posting_review(p_collection_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_process_distribution_pilot(p_collection_id) then
    return false;
  end if;
  update public.distribution_posting_queue q
  set review_reason = left(coalesce(nullif(btrim(p_reason), ''), 'Review required'), 300),
      review_at = clock_timestamp()
  where q.collection_id = p_collection_id
    and q.verified_at is null;
  return found;
end;
$$;

revoke all on function public.report_distribution_posting_review(uuid, text)
  from public, anon, authenticated;
grant execute on function public.report_distribution_posting_review(uuid, text) to authenticated;

create or replace function public.distribution_collection_posting_status(p_collection_ids uuid[])
returns table (collection_id uuid, tally_voucher_number text, posting_status text,
               queued_at timestamptz, review_reason text)
language sql
stable
security definer
set search_path = ''
as $$
  select q.collection_id, q.tally_voucher_number,
    case
      when q.verified_at is not null and c.status = 'cancelled' then
        case
          when q.tally_cancelled_at is not null then 'tally_cancelled'
          when q.manual_completed_at is not null then 'manual_complete'
          when q.cancel_review_reason is not null then 'cancel_review'
          when q.cancel_reserved_at is not null then 'cancel_pending'
          when s.automatic_enabled and s.automatic_cancel_enabled then 'cancel_queued'
          else 'manual_pending'
        end
      when q.verified_at is not null then
        case
          when a.approval_id is not null and a.review_reason is not null then 'correction_review'
          when a.approval_id is not null and a.send_reserved_at is not null then 'correction_pending'
          when a.approval_id is not null and a.approved_snapshot = cur.snapshot then 'correction_queued'
          when cur.snapshot is distinct from (q.snapshot - array['id', 'created_at', 'approved_at']) then 'correction_needed'
          else 'posted'
        end
      when q.send_reserved_at is not null then 'verification_pending'
      when q.review_reason is not null then 'review'
      else 'queued'
    end,
    q.queued_at,
    case
      when q.verified_at is null then q.review_reason
      when q.verified_at is not null and c.status = 'cancelled' and q.tally_cancelled_at is null
        and q.manual_completed_at is null then q.cancel_review_reason
      when q.verified_at is not null and c.status <> 'cancelled' then a.review_reason
    end
  from public.distribution_posting_queue q
  join public.dist_collections c on c.id = q.collection_id
  left join public.distribution_posting_settings s on s.singleton
  cross join lateral (select jsonb_build_object(
    'date', c.date, 'party_id', c.party_id, 'amount', c.amount, 'account', c.account
  ) as snapshot) cur
  left join lateral (
    select x.approval_id, x.approved_snapshot, x.send_reserved_at, x.review_reason
    from public.distribution_posting_correction_approvals x
    where x.collection_id = q.collection_id and x.tally_alter_id = q.tally_alter_id
      and x.tally_guid = q.tally_guid
    order by x.send_reserved_at is not null desc, x.approved_at desc
    limit 1
  ) a on true
  where public.my_role() = 'admin'
    and q.collection_id = any(p_collection_ids);
$$;

revoke all on function public.distribution_collection_posting_status(uuid[])
  from public, anon, authenticated;
grant execute on function public.distribution_collection_posting_status(uuid[])
  to authenticated;

-- ---------------------------------------------------------------------------
-- G-06: Exclude collections with an in-flight reserved correction from cancel work.
-- ---------------------------------------------------------------------------
create or replace function public.list_distribution_cancel_work()
returns table (collection_id uuid, voucher_date date, tally_guid text, tally_master_id text,
               tally_voucher_number text, reserved boolean)
language sql stable security definer set search_path = ''
as $$
  select q.collection_id, (q.snapshot->>'date')::date, q.tally_guid, q.tally_master_id,
         q.tally_voucher_number, q.cancel_reserved_at is not null
  from public.distribution_posting_queue q
  join public.dist_collections c on c.id = q.collection_id
  join public.distribution_posting_settings s on s.singleton
  where s.automatic_enabled and s.automatic_cancel_enabled
    and public.can_process_distribution_pilot(q.collection_id)
    and q.verified_at is not null and c.status = 'cancelled'
    and q.manual_completed_at is null and q.tally_cancelled_at is null
    and (q.cancel_reserved_at is null or q.cancel_review_reason is null)
    and not exists (
      select 1 from public.distribution_posting_correction_approvals a
      where a.collection_id = q.collection_id and a.tally_guid = q.tally_guid
        and a.tally_alter_id = q.tally_alter_id and a.send_reserved_at is not null
    )
    and c.updated_at < clock_timestamp() - interval '10 seconds'
  order by (q.cancel_review_reason is not null), c.updated_at, q.collection_id
  limit 50;
$$;

revoke all on function public.list_distribution_cancel_work() from public, anon, authenticated;
grant execute on function public.list_distribution_cancel_work() to authenticated;

-- ---------------------------------------------------------------------------
-- G-05 (Cash & Bank): Prioritize unreviewed rows ahead of review-flagged rows.
-- ---------------------------------------------------------------------------
create or replace function public.list_cashbank_posting_work()
returns table (collection_id uuid, kind text, snapshot jsonb, previous jsonb, party text,
               reserved boolean, tally_guid text, tally_master_id text,
               tally_voucher_number text, tally_alter_id text, claimed_guids text[])
language sql stable security definer set search_path = ''
as $$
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
    from public.dist_collections c
    join public.distribution_posting_settings s on s.singleton
    left join public.cashbank_posting_queue b on b.collection_id = c.id
    cross join lateral (select public.cashbank_source_snapshot(c.id) as snapshot) src
    where c.status = 'approved' and c.date >= s.cashbank_from_date
      and (b.verified_at is null) and src.snapshot is not null
      and (b.collection_id is null or b.send_reserved_at is null
           or (b.verified_at is null and b.review_reason is null))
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
    cross join lateral (select public.cashbank_source_snapshot(c.id) as snapshot) src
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
  where public.can_process_cashbank(w.collection_id)
  order by w.has_review, w.sort_date, w.sort_at, w.collection_id
  limit 100;
$$;

revoke all on function public.list_cashbank_posting_work() from public, anon, authenticated;
grant execute on function public.list_cashbank_posting_work() to authenticated;

-- ---------------------------------------------------------------------------
-- G-06 (Cash & Bank): Block approved->pending/hold and edits while a Cash & Bank
-- send or correction is in flight (protects pre-Distribution rows too).
-- ---------------------------------------------------------------------------
create or replace function public.guard_cashbank_posted_collection()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  mirror public.cashbank_posting_queue;
begin
  if coalesce(current_setting('request.jwt.claims', true), '') = ''
     and current_setting('nabiad.allow_posted_change', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  select * into mirror from public.cashbank_posting_queue
  where collection_id = old.id and send_reserved_at is not null;
  if not found then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if old.status = 'cancelled'
       and (mirror.tally_cancelled_at is not null or mirror.manual_completed_at is not null) then
      return old;
    end if;
    raise exception 'এই collection-এর Cash & Bank Tally voucher আছে, তাই মুছে ফেলা যাবে না। আগে Cancel করুন; Cash & Bank voucher বাতিল হলে Admin মুছতে পারবেন। / This collection has a Cash & Bank Tally voucher, so it cannot be deleted. Cancel it first; an Admin can delete it once the Cash & Bank voucher is cancelled.'
      using errcode = 'P0001';
  end if;
  if old.status = 'approved' and new.status not in ('approved', 'cancelled') then
    raise exception 'এই collection-এর Cash & Bank Tally voucher আছে, তাই Pending বা Hold-এ ফেরানো যাবে না। Cancel ব্যবহার করুন। / This collection has a Cash & Bank Tally voucher, so it cannot go back to Pending or Hold. Use Cancel instead.'
      using errcode = 'P0001';
  end if;
  if old.status = 'cancelled' and new.status is distinct from 'cancelled'
     and (mirror.cancel_reserved_at is not null or mirror.tally_cancelled_at is not null
          or mirror.manual_completed_at is not null) then
    raise exception 'এই collection-এর Cash & Bank Tally voucher বাতিল হয়েছে। নতুন collection দিন। / The Cash & Bank Tally voucher of this collection has been cancelled. Enter a new collection instead.'
      using errcode = 'P0001';
  end if;
  if (new.date, new.party_id, new.amount, new.account)
     is distinct from (old.date, old.party_id, old.amount, old.account) then
    if mirror.verified_at is null then
      raise exception 'এই collection-এর Cash & Bank voucher এখন Tally-তে যাচ্ছে। নিশ্চিত হওয়ার পর এডিট করুন। / The Cash & Bank voucher of this collection is being sent to Tally. Edit it after Tally confirms it.'
        using errcode = 'P0001';
    end if;
    if mirror.correction_reserved_at is not null then
      raise exception 'এই collection-এর Cash & Bank Tally আপডেট চলছে। তারপর এডিট করুন। / The Cash & Bank Tally update of this collection is in progress. Edit it after that.'
        using errcode = 'P0001';
    end if;
    if old.status <> 'approved' or new.status <> 'approved' then
      raise exception 'বাতিল হওয়া collection-এর Cash & Bank তথ্য বদলানো যাবে না। নতুন collection দিন। / The values of a cancelled collection with a Cash & Bank voucher cannot change. Enter a new collection instead.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.guard_cashbank_posted_collection() from public, anon, authenticated;

drop trigger if exists guard_cashbank_posted_collection on public.dist_collections;
create trigger guard_cashbank_posted_collection
before update or delete on public.dist_collections
for each row
execute function public.guard_cashbank_posted_collection();

commit;
