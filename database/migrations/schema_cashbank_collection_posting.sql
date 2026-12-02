-- Post approved Distribution collections into the Tally company "Nabiad-Cash & Bank" too.
-- Follow-up to the Distribution posting migrations (queue, automatic, review, cancel,
-- correction_auto, posted_lock). Distribution posting itself is not changed.
--
-- The Journal in Nabiad-Cash & Bank is: Dr the bank ledger of the collection's account,
-- Cr the "Nabiad Distribution Ltd." ledger, same date and amount. The Bridge maps the app's
-- account (for example BBL-1001) to the Tally bank ledger from its own config.
--
-- Scope (owner decisions, 2026-12-02):
-- * Every approved collection dated on or after cashbank_from_date (2026-11-01), whose account
--   is a bank account. Cash, bKash and NAGAD accounts (cashbank_skip_accounts, prefix match,
--   any case) are never posted here; they reach Cash & Bank as cash vouchers.
-- * A collection already entered by hand in Cash & Bank is not posted again: before sending,
--   the Bridge looks for that hand entry in Tally and records it (matched_manual).
-- * A collection that is in Distribution posting is mirrored only after its Distribution
--   voucher is verified, with the values of that voucher. An older collection (before
--   Distribution posting) uses the collection's own values.
--
-- Activation is a separate, opt-in step. Applying this file changes nothing in Tally:
--   update public.distribution_posting_settings
--   set cashbank_enabled = true, cashbank_from_date = '2026-11-01' where singleton;
-- Rollback (stops new sends, keeps every audit column):
--   update public.distribution_posting_settings set cashbank_enabled = false where singleton;
--
-- Safety rules (same as Distribution posting):
-- * Each send, correction and cancel is reserved exactly once. A reservation Tally did not
--   confirm is never resent; it waits for the Admin. A check that fails before the
--   reservation (for example the company is closed in Tally) is retried.
-- * When the collection's values change (for a Distribution-posted collection: after the
--   Admin-approved Distribution correction), the Bridge alters the same Cash & Bank voucher.
--   When the collection is cancelled, the Bridge cancels it. A hand entry the Bridge matched
--   is never altered or cancelled by the Bridge: the app asks for the manual step.
-- * A collection with a Cash & Bank voucher cannot be deleted until that voucher is cancelled
--   (or the manual step is marked complete), and cannot be approved again after its cancel.
begin;

alter table public.distribution_posting_settings
  add column if not exists cashbank_enabled boolean not null default false,
  add column if not exists cashbank_from_date date,
  add column if not exists cashbank_skip_accounts text[] not null default array['cash', 'bkash', 'nagad'];

create table if not exists public.cashbank_posting_queue (
  collection_id uuid primary key,  -- kept even if the collection is deleted later (audit)
  -- The values in the Tally voucher: date, party_id, amount, account.
  snapshot jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  send_reserved_at timestamptz,
  review_reason text,
  review_at timestamptz,
  tally_guid text unique,
  tally_voucher_number text,
  tally_alter_id text,
  tally_master_id text,
  verified_at timestamptz,
  matched_manual boolean not null default false,
  correction_snapshot jsonb,
  correction_reserved_at timestamptz,
  correction_review_reason text,
  correction_review_at timestamptz,
  cancel_reserved_at timestamptz,
  tally_cancelled_at timestamptz,
  cancel_review_reason text,
  cancel_review_at timestamptz,
  manual_completed_at timestamptz,
  manual_completed_by uuid
);

alter table public.cashbank_posting_queue enable row level security;
revoke all on public.cashbank_posting_queue from public, anon, authenticated;

-- date, party_id, amount, account of a collection row or of a Distribution queue snapshot.
create or replace function public.cashbank_core_snapshot(p_snapshot jsonb)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object(
    'date', p_snapshot->'date', 'party_id', p_snapshot->'party_id',
    'amount', p_snapshot->'amount', 'account', p_snapshot->'account'
  );
$$;

revoke all on function public.cashbank_core_snapshot(jsonb) from public, anon, authenticated;

-- The values the Cash & Bank voucher must have, or null when the collection is out of scope
-- or its Distribution voucher is not verified yet.
create or replace function public.cashbank_source_snapshot(p_collection_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case
    when q.collection_id is null then public.cashbank_core_snapshot(jsonb_build_object(
      'date', c.date, 'party_id', c.party_id, 'amount', c.amount, 'account', c.account))
    when q.verified_at is not null then public.cashbank_core_snapshot(q.snapshot)
  end
  from public.dist_collections c
  join public.distribution_posting_settings s on s.singleton
  left join public.distribution_posting_queue q on q.collection_id = c.id
  where c.id = p_collection_id
    and s.cashbank_from_date is not null and c.date >= s.cashbank_from_date
    and nullif(btrim(c.account), '') is not null
    and not exists (select 1 from unnest(s.cashbank_skip_accounts) k
                    where lower(btrim(c.account)) like lower(k) || '%');
$$;

revoke all on function public.cashbank_source_snapshot(uuid) from public, anon, authenticated;

-- Only the Bridge account that may process Distribution posting, and only while switched on.
create or replace function public.can_process_cashbank(p_collection_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.can_process_distribution_pilot(p_collection_id) and exists (
    select 1 from public.distribution_posting_settings s
    where s.singleton and s.automatic_enabled and s.cashbank_enabled
      and s.cashbank_from_date is not null
  );
$$;

revoke all on function public.can_process_cashbank(uuid) from public, anon, authenticated;

-- Work for the Bridge. kind: post, correct or cancel.
-- snapshot = the values the voucher must have; previous = the values it has now (correct only);
-- claimed_guids = Cash & Bank vouchers of that date already linked to a collection.
drop function if exists public.list_cashbank_posting_work();
create function public.list_cashbank_posting_work()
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
  order by w.sort_date, w.sort_at, w.collection_id
  limit 100;
$$;

revoke all on function public.list_cashbank_posting_work() from public, anon, authenticated;
grant execute on function public.list_cashbank_posting_work() to authenticated;

-- Reserve the first send exactly once, only for the current source values.
create or replace function public.reserve_cashbank_send(p_collection_id uuid, p_snapshot jsonb)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id) then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'approved' for update;
  if not found then
    return false;
  end if;
  perform 1 from public.distribution_posting_queue where collection_id = p_collection_id for update;
  if public.cashbank_source_snapshot(p_collection_id) is distinct from p_snapshot then
    return false;
  end if;
  insert into public.cashbank_posting_queue as b (collection_id, snapshot, send_reserved_at)
  values (p_collection_id, p_snapshot, clock_timestamp())
  on conflict (collection_id) do update
    set snapshot = excluded.snapshot, send_reserved_at = excluded.send_reserved_at,
        review_reason = null, review_at = null
    where b.send_reserved_at is null;
  return found;
end;
$$;

revoke all on function public.reserve_cashbank_send(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reserve_cashbank_send(uuid, jsonb) to authenticated;

-- Record the voucher the Bridge read back from Tally after the send.
create or replace function public.confirm_cashbank_send(
  p_collection_id uuid, p_tally_guid text, p_voucher_number text,
  p_alter_id text default null, p_master_id text default null
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id)
    or nullif(btrim(p_tally_guid), '') is null
    or nullif(btrim(p_voucher_number), '') is null then
    return false;
  end if;
  update public.cashbank_posting_queue b
  set tally_guid = p_tally_guid, tally_voucher_number = p_voucher_number,
      tally_alter_id = p_alter_id, tally_master_id = p_master_id,
      verified_at = clock_timestamp()
  where b.collection_id = p_collection_id and b.send_reserved_at is not null
    and b.verified_at is null;
  if found then
    return true;
  end if;
  -- Repeating the same confirmation is harmless.
  perform 1 from public.cashbank_posting_queue b
  where b.collection_id = p_collection_id and b.verified_at is not null
    and b.tally_guid = p_tally_guid and b.tally_voucher_number = p_voucher_number;
  return found;
end;
$$;

revoke all on function public.confirm_cashbank_send(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.confirm_cashbank_send(uuid, text, text, text, text) to authenticated;

-- The collection is already in Cash & Bank as a hand entry: link it, never post again.
-- One hand entry can belong to one collection only (tally_guid is unique).
create or replace function public.record_cashbank_manual_match(
  p_collection_id uuid, p_snapshot jsonb, p_tally_guid text, p_voucher_number text,
  p_alter_id text default null, p_master_id text default null
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id)
    or nullif(btrim(p_tally_guid), '') is null
    or nullif(btrim(p_voucher_number), '') is null then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'approved' for update;
  if not found or public.cashbank_source_snapshot(p_collection_id) is distinct from p_snapshot then
    return false;
  end if;
  if exists (select 1 from public.cashbank_posting_queue where tally_guid = p_tally_guid) then
    return false;
  end if;
  insert into public.cashbank_posting_queue as b
    (collection_id, snapshot, send_reserved_at, verified_at, matched_manual,
     tally_guid, tally_voucher_number, tally_alter_id, tally_master_id)
  values (p_collection_id, p_snapshot, clock_timestamp(), clock_timestamp(), true,
          p_tally_guid, p_voucher_number, p_alter_id, p_master_id)
  on conflict (collection_id) do update
    set snapshot = excluded.snapshot, send_reserved_at = excluded.send_reserved_at,
        verified_at = excluded.verified_at, matched_manual = true,
        tally_guid = excluded.tally_guid, tally_voucher_number = excluded.tally_voucher_number,
        tally_alter_id = excluded.tally_alter_id, tally_master_id = excluded.tally_master_id,
        review_reason = null, review_at = null
    where b.send_reserved_at is null;
  return found;
end;
$$;

revoke all on function public.record_cashbank_manual_match(uuid, jsonb, text, text, text, text) from public, anon, authenticated;
grant execute on function public.record_cashbank_manual_match(uuid, jsonb, text, text, text, text) to authenticated;

-- Reserve one alteration of the voucher to the current source values.
create or replace function public.reserve_cashbank_correction(
  p_collection_id uuid, p_snapshot jsonb, p_alter_id text
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id) then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'approved' for update;
  if not found then
    return false;
  end if;
  perform 1 from public.distribution_posting_queue where collection_id = p_collection_id for update;
  if public.cashbank_source_snapshot(p_collection_id) is distinct from p_snapshot then
    return false;
  end if;
  update public.cashbank_posting_queue b
  set correction_snapshot = p_snapshot, correction_reserved_at = clock_timestamp(),
      correction_review_reason = null, correction_review_at = null
  where b.collection_id = p_collection_id and b.verified_at is not null and not b.matched_manual
    and b.correction_reserved_at is null
    and b.cancel_reserved_at is null and b.tally_cancelled_at is null and b.manual_completed_at is null
    and b.tally_alter_id = p_alter_id
    and b.tally_master_id ~ '^[0-9]+$'
    and b.snapshot is distinct from p_snapshot;
  return found;
end;
$$;

revoke all on function public.reserve_cashbank_correction(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.reserve_cashbank_correction(uuid, jsonb, text) to authenticated;

-- Record the altered voucher (same GUID and Master ID, new Alter ID) read back from Tally.
create or replace function public.confirm_cashbank_correction(
  p_collection_id uuid, p_guid text, p_master_id text, p_voucher_number text, p_alter_id text
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id)
    or nullif(btrim(p_alter_id), '') is null
    or nullif(btrim(p_voucher_number), '') is null then
    return false;
  end if;
  update public.cashbank_posting_queue b
  set snapshot = b.correction_snapshot, tally_alter_id = p_alter_id,
      tally_voucher_number = p_voucher_number,
      correction_snapshot = null, correction_reserved_at = null,
      correction_review_reason = null, correction_review_at = null
  where b.collection_id = p_collection_id and b.correction_reserved_at is not null
    and b.tally_guid = p_guid and b.tally_master_id = p_master_id
    and p_alter_id is distinct from b.tally_alter_id;
  return found;
end;
$$;

revoke all on function public.confirm_cashbank_correction(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.confirm_cashbank_correction(uuid, text, text, text, text) to authenticated;

-- Reserve the Tally cancel exactly once, while the collection is cancelled.
create or replace function public.reserve_cashbank_cancel(p_collection_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id) then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'cancelled' for update;
  if not found then
    return false;
  end if;
  update public.cashbank_posting_queue b
  set cancel_reserved_at = clock_timestamp(), cancel_review_reason = null, cancel_review_at = null
  where b.collection_id = p_collection_id and b.verified_at is not null and not b.matched_manual
    and b.cancel_reserved_at is null and b.correction_reserved_at is null
    and b.tally_cancelled_at is null and b.manual_completed_at is null;
  return found;
end;
$$;

revoke all on function public.reserve_cashbank_cancel(uuid) from public, anon, authenticated;
grant execute on function public.reserve_cashbank_cancel(uuid) to authenticated;

-- Record a cancel the Bridge read back from Tally (sent by the Bridge, or done by hand in Tally).
create or replace function public.confirm_cashbank_cancel(p_collection_id uuid, p_tally_guid text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_cashbank(p_collection_id) or nullif(btrim(p_tally_guid), '') is null then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'cancelled' for update;
  if not found then
    return false;
  end if;
  update public.cashbank_posting_queue b
  set tally_cancelled_at = coalesce(b.tally_cancelled_at, clock_timestamp())
  where b.collection_id = p_collection_id and b.verified_at is not null
    and b.tally_guid = p_tally_guid and b.manual_completed_at is null;
  return found;
end;
$$;

revoke all on function public.confirm_cashbank_cancel(uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_cashbank_cancel(uuid, text) to authenticated;

-- The Bridge explains why it stopped. p_kind: post, correct or cancel.
-- A post that fails before its reservation keeps its reason and is retried.
create or replace function public.report_cashbank_review(p_collection_id uuid, p_kind text, p_reason text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  reason text := left(coalesce(nullif(btrim(p_reason), ''), 'Review required'), 300);
  source jsonb;
begin
  if not public.can_process_cashbank(p_collection_id) then
    return false;
  end if;
  if p_kind = 'post' then
    source := public.cashbank_source_snapshot(p_collection_id);
    if source is null then
      return false;
    end if;
    insert into public.cashbank_posting_queue as b (collection_id, snapshot, review_reason, review_at)
    values (p_collection_id, source, reason, clock_timestamp())
    on conflict (collection_id) do update
      set review_reason = excluded.review_reason, review_at = excluded.review_at
      where b.verified_at is null;
  elsif p_kind = 'correct' then
    update public.cashbank_posting_queue b
    set correction_review_reason = reason, correction_review_at = clock_timestamp()
    where b.collection_id = p_collection_id and b.verified_at is not null;
  elsif p_kind = 'cancel' then
    update public.cashbank_posting_queue b
    set cancel_review_reason = reason, cancel_review_at = clock_timestamp()
    where b.collection_id = p_collection_id and b.verified_at is not null
      and b.tally_cancelled_at is null and b.manual_completed_at is null;
  else
    return false;
  end if;
  return found;
end;
$$;

revoke all on function public.report_cashbank_review(uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_cashbank_review(uuid, text, text) to authenticated;

-- Admin: the Cash & Bank state per collection.
-- queued, review, verification_pending, posted, manual_entry (hand entry found in Tally),
-- manual_changed (hand entry, but the collection changed: fix it in Tally), correction_queued,
-- correction_pending, correction_review, cancel_queued, cancel_pending, cancel_review,
-- tally_cancelled, manual_pending, manual_complete.
create or replace function public.cashbank_collection_posting_status(p_collection_ids uuid[])
returns table (collection_id uuid, tally_voucher_number text, posting_status text, review_reason text)
language sql stable security definer set search_path = ''
as $$
  select c.id, b.tally_voucher_number,
    case
      when c.status = 'cancelled' then
        case
          when b.tally_cancelled_at is not null then 'tally_cancelled'
          when b.manual_completed_at is not null then 'manual_complete'
          when b.verified_at is null or b.matched_manual then 'manual_pending'
          when b.cancel_review_reason is not null then 'cancel_review'
          when b.cancel_reserved_at is not null then 'cancel_pending'
          when s.cashbank_enabled then 'cancel_queued'
          else 'manual_pending'
        end
      when b.verified_at is not null and b.matched_manual then
        case when src.snapshot is not null and src.snapshot is distinct from b.snapshot
             then 'manual_changed' else 'manual_entry' end
      when b.verified_at is not null then
        case
          when b.correction_review_reason is not null and b.correction_reserved_at is not null then 'correction_review'
          when b.correction_reserved_at is not null then 'correction_pending'
          when src.snapshot is not null and src.snapshot is distinct from b.snapshot then
            case when b.correction_review_reason is not null then 'correction_review' else 'correction_queued' end
          else 'posted'
        end
      when b.send_reserved_at is not null then
        case when b.review_reason is not null then 'review' else 'verification_pending' end
      when b.review_reason is not null then 'review'
      else 'queued'
    end,
    case
      when c.status = 'cancelled' then b.cancel_review_reason
      when b.verified_at is not null then b.correction_review_reason
      else b.review_reason
    end
  from public.dist_collections c
  join public.distribution_posting_settings s on s.singleton
  cross join lateral (select public.cashbank_source_snapshot(c.id) as snapshot) src
  left join public.cashbank_posting_queue b on b.collection_id = c.id
  where public.my_role() = 'admin'
    and c.id = any(p_collection_ids)
    and (
      (b.collection_id is not null and (b.send_reserved_at is not null or c.status <> 'cancelled'))
      or (s.cashbank_enabled and c.status = 'approved' and src.snapshot is not null)
    );
$$;

revoke all on function public.cashbank_collection_posting_status(uuid[]) from public, anon, authenticated;
grant execute on function public.cashbank_collection_posting_status(uuid[]) to authenticated;

-- Admin: the voucher was handled by hand in Tally (cancelled collection only).
create or replace function public.complete_cashbank_manual(p_collection_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if public.my_role() is distinct from 'admin' or auth.uid() is null then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'cancelled' for update;
  if not found then
    return false;
  end if;
  update public.cashbank_posting_queue b
  set manual_completed_at = coalesce(b.manual_completed_at, clock_timestamp()),
      manual_completed_by = coalesce(b.manual_completed_by, auth.uid())
  where b.collection_id = p_collection_id and b.send_reserved_at is not null
    and b.tally_cancelled_at is null;
  return found;
end;
$$;

revoke all on function public.complete_cashbank_manual(uuid) from public, anon, authenticated;
grant execute on function public.complete_cashbank_manual(uuid) to authenticated;

-- Delete and re-approval rules for a collection that has (or may have) a Cash & Bank voucher.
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
  if old.status = 'cancelled' and new.status is distinct from 'cancelled'
     and (mirror.cancel_reserved_at is not null or mirror.tally_cancelled_at is not null
          or mirror.manual_completed_at is not null) then
    raise exception 'এই collection-এর Cash & Bank Tally voucher বাতিল হয়েছে। নতুন collection দিন। / The Cash & Bank Tally voucher of this collection has been cancelled. Enter a new collection instead.'
      using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

revoke all on function public.guard_cashbank_posted_collection() from public, anon, authenticated;

drop trigger if exists guard_cashbank_posted_collection on public.dist_collections;
create trigger guard_cashbank_posted_collection
before update of status or delete on public.dist_collections
for each row
execute function public.guard_cashbank_posted_collection();

commit;
