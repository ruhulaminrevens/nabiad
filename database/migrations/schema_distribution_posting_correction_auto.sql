-- Send an approved edit of a posted Distribution collection to Tally automatically.
-- Follow-up to schema_distribution_posting_queue.sql (correction approvals) and
-- schema_distribution_posting_cancel.sql (automatic cancel).
--
-- Activation is a separate, opt-in step. Applying this file changes nothing in Tally:
--   update public.distribution_posting_settings set automatic_correction_enabled = true where singleton;
-- Rollback (stops new automatic corrections, keeps every approval and audit column):
--   update public.distribution_posting_settings set automatic_correction_enabled = false where singleton;
--
-- Also shortens the wait before the Bridge cancels a cancelled collection's voucher from
-- 2 minutes to 10 seconds (owner decision, 2026-12-01).
--
-- Safety rules (unchanged from the manual correction path):
-- * Only an edit the Admin approved after seeing the before/after preview is sent.
-- * The approval is bound to the Tally revision (Alter ID) it was made for, and is sent only
--   while the collection still has exactly the approved values.
-- * Each approval is reserved once; a reservation Tally did not confirm is never resent and
--   waits for the Admin. A check that fails before the reservation is retried.
-- * The Bridge alters the original voucher (same GUID and Master ID) and saves the new
--   revision only after reading it back from Tally.
begin;

alter table public.distribution_posting_settings
  add column if not exists automatic_correction_enabled boolean not null default false;

alter table public.distribution_posting_correction_approvals
  add column if not exists review_reason text,
  add column if not exists review_at timestamptz;

-- Work for the Bridge: approved corrections for the current Tally revision, values unchanged since.
create or replace function public.list_distribution_correction_work()
returns table (collection_id uuid, approval_id uuid, reserved boolean)
language sql stable security definer set search_path = ''
as $$
  select a.collection_id, a.approval_id, a.send_reserved_at is not null
  from public.distribution_posting_correction_approvals a
  join public.distribution_posting_queue q on q.collection_id = a.collection_id
  join public.dist_collections c on c.id = a.collection_id
  join public.distribution_posting_settings s on s.singleton
  where s.automatic_enabled and s.automatic_correction_enabled
    and public.can_process_distribution_pilot(a.collection_id)
    and c.status = 'approved' and q.verified_at is not null
    and q.tally_guid = a.tally_guid and q.tally_alter_id = a.tally_alter_id
    -- A failure before the reservation is retried; one after it waits for the Admin.
    and (a.send_reserved_at is null or a.review_reason is null)
    and a.approved_snapshot = jsonb_build_object(
      'date', c.date, 'party_id', c.party_id, 'amount', c.amount, 'account', c.account
    )
  order by a.approved_at, a.approval_id
  limit 50;
$$;

revoke all on function public.list_distribution_correction_work() from public, anon, authenticated;
grant execute on function public.list_distribution_correction_work() to authenticated;

-- The Bridge explains why it stopped; the Admin checks Tally.
create or replace function public.report_distribution_correction_review(
  p_collection_id uuid, p_approval_id uuid, p_reason text
)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_distribution_pilot(p_collection_id) then
    return false;
  end if;
  update public.distribution_posting_correction_approvals a
  set review_reason = left(coalesce(nullif(btrim(p_reason), ''), 'Review required'), 300),
      review_at = clock_timestamp()
  from public.distribution_posting_queue q
  where a.approval_id = p_approval_id and a.collection_id = p_collection_id
    and q.collection_id = a.collection_id and q.tally_alter_id = a.tally_alter_id;
  return found;
end;
$$;

revoke all on function public.report_distribution_correction_review(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.report_distribution_correction_review(uuid, uuid, text) to authenticated;

-- Reserving clears a reason left by a failed check before the reservation. Otherwise unchanged.
create or replace function public.reserve_distribution_correction_send(
  p_collection_id uuid, p_approval_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  collection_row public.dist_collections;
  posting public.distribution_posting_queue;
begin
  if not public.can_process_distribution_pilot(p_collection_id) then
    return false;
  end if;
  select * into collection_row from public.dist_collections
  where id = p_collection_id and status = 'approved' for update;
  if not found then
    return false;
  end if;
  select * into posting from public.distribution_posting_queue
  where collection_id = p_collection_id and verified_at is not null for update;
  if not found or posting.tally_master_id is null or posting.tally_master_id !~ '^[0-9]+$' then
    return false;
  end if;

  update public.distribution_posting_correction_approvals a
  set send_reserved_at = clock_timestamp(), review_reason = null, review_at = null
  where a.approval_id = p_approval_id and a.collection_id = p_collection_id
    and a.send_reserved_at is null and a.tally_guid = posting.tally_guid
    and a.tally_alter_id = posting.tally_alter_id
    and a.approved_snapshot = jsonb_build_object(
      'date', collection_row.date, 'party_id', collection_row.party_id,
      'amount', collection_row.amount, 'account', collection_row.account
    )
    and not exists (
      select 1 from public.distribution_posting_correction_approvals prior
      where prior.collection_id = a.collection_id
        and prior.tally_alter_id = a.tally_alter_id and prior.send_reserved_at is not null
    );
  return found;
end;
$$;

revoke all on function public.reserve_distribution_correction_send(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.reserve_distribution_correction_send(uuid, uuid)
  to authenticated;

-- Cancel wait: 10 seconds instead of 2 minutes. Otherwise identical to schema_distribution_posting_cancel.sql.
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
    and c.updated_at < clock_timestamp() - interval '10 seconds'
  order by c.updated_at, q.collection_id
  limit 50;
$$;

revoke all on function public.list_distribution_cancel_work() from public, anon, authenticated;
grant execute on function public.list_distribution_cancel_work() to authenticated;

-- Same columns as before. New states for an approved, posted collection:
-- correction_needed (edited, not yet approved for Tally), correction_queued (approved, Bridge will send),
-- correction_pending (sent, awaiting read-back), correction_review (Bridge stopped, see reason).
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
      when q.verified_at is null and q.send_reserved_at is null then q.review_reason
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
  -- The newest approval for the current Tally revision, if any.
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

commit;
