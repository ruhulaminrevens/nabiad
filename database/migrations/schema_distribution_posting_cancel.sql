-- Cancel the Tally voucher when a posted Distribution collection is cancelled in Nabiad.
-- Follow-up to schema_distribution_posting_queue.sql, _automatic.sql and _review.sql.
--
-- Activation is a separate, opt-in step. Applying this file changes nothing in Tally:
--   update public.distribution_posting_settings set automatic_cancel_enabled = true where singleton;
-- Rollback (stops new cancel reservations, keeps every audit column):
--   update public.distribution_posting_settings set automatic_cancel_enabled = false where singleton;
--
-- Safety rules:
-- * Only a collection that has been cancelled for at least 2 minutes is offered to the Bridge,
--   so an accidental Cancel can be undone first.
-- * A Tally cancel is reserved exactly once. A reservation that Tally did not confirm is never
--   resent; it waits for the Admin's manual check. A check that fails before the reservation
--   (for example Tally has the company closed) is simply retried.
-- * Once a Tally cancel is reserved or done (or the manual action is marked complete), the
--   collection cannot be approved again, because its Tally voucher is no longer active.
-- * The existing "Mark Tally action complete" button keeps working in every case.
begin;

alter table public.distribution_posting_settings
  add column if not exists automatic_cancel_enabled boolean not null default false;

alter table public.distribution_posting_queue
  add column if not exists cancel_reserved_at timestamptz,
  add column if not exists tally_cancelled_at timestamptz,
  add column if not exists cancel_review_reason text,
  add column if not exists cancel_review_at timestamptz;

-- Work for the Bridge: posted collections that are now cancelled and need no manual step.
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
    -- A failure before the reservation is retried; one after it waits for the Admin.
    and (q.cancel_reserved_at is null or q.cancel_review_reason is null)
    and c.updated_at < clock_timestamp() - interval '2 minutes'
  order by c.updated_at, q.collection_id
  limit 50;
$$;

revoke all on function public.list_distribution_cancel_work() from public, anon, authenticated;
grant execute on function public.list_distribution_cancel_work() to authenticated;

-- Reserve the Tally cancel exactly once, while the collection is locked and still cancelled.
create or replace function public.reserve_distribution_cancel_send(p_collection_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_distribution_pilot(p_collection_id) then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'cancelled' for update;
  if not found then
    return false;
  end if;
  update public.distribution_posting_queue q
  set cancel_reserved_at = clock_timestamp(), cancel_review_reason = null, cancel_review_at = null
  where q.collection_id = p_collection_id
    and q.verified_at is not null and q.cancel_reserved_at is null
    and q.manual_completed_at is null and q.tally_cancelled_at is null
    and exists (
      select 1 from public.distribution_posting_settings s
      where s.singleton and s.automatic_enabled and s.automatic_cancel_enabled
    );
  return found;
end;
$$;

revoke all on function public.reserve_distribution_cancel_send(uuid) from public, anon, authenticated;
grant execute on function public.reserve_distribution_cancel_send(uuid) to authenticated;

-- Record a cancel the Bridge has read back from Tally (sent by the Bridge, or done by hand in Tally).
create or replace function public.confirm_distribution_cancel(p_collection_id uuid, p_tally_guid text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_distribution_pilot(p_collection_id)
    or nullif(btrim(p_tally_guid), '') is null then
    return false;
  end if;
  perform 1 from public.dist_collections
  where id = p_collection_id and status = 'cancelled' for update;
  if not found then
    return false;
  end if;
  update public.distribution_posting_queue q
  set tally_cancelled_at = coalesce(q.tally_cancelled_at, clock_timestamp())
  where q.collection_id = p_collection_id and q.verified_at is not null
    and q.tally_guid = p_tally_guid and q.manual_completed_at is null;
  return found;
end;
$$;

revoke all on function public.confirm_distribution_cancel(uuid, text) from public, anon, authenticated;
grant execute on function public.confirm_distribution_cancel(uuid, text) to authenticated;

-- The Bridge explains why it stopped; the Admin then checks Tally and uses the manual button.
create or replace function public.report_distribution_cancel_review(p_collection_id uuid, p_reason text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_process_distribution_pilot(p_collection_id) then
    return false;
  end if;
  update public.distribution_posting_queue q
  set cancel_review_reason = left(coalesce(nullif(btrim(p_reason), ''), 'Review required'), 300),
      cancel_review_at = clock_timestamp()
  where q.collection_id = p_collection_id and q.verified_at is not null
    and q.tally_cancelled_at is null and q.manual_completed_at is null;
  return found;
end;
$$;

revoke all on function public.report_distribution_cancel_review(uuid, text) from public, anon, authenticated;
grant execute on function public.report_distribution_cancel_review(uuid, text) to authenticated;

-- A collection whose Tally voucher is (being) cancelled must not become Approved again.
create or replace function public.guard_distribution_cancelled_voucher()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.distribution_posting_queue q
    where q.collection_id = old.id and q.verified_at is not null
      and (q.cancel_reserved_at is not null or q.tally_cancelled_at is not null
           or q.manual_completed_at is not null)
  ) then
    raise exception 'The Tally voucher of this collection has been cancelled. Enter a new collection instead.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_distribution_cancelled_voucher() from public, anon, authenticated;

drop trigger if exists guard_distribution_cancelled_voucher on public.dist_collections;
create trigger guard_distribution_cancelled_voucher
before update of status on public.dist_collections
for each row
when (old.status = 'cancelled' and new.status is distinct from 'cancelled')
execute function public.guard_distribution_cancelled_voucher();

-- Same columns as before. New states for a cancelled, posted collection:
-- cancel_queued (Bridge will cancel), cancel_pending (sent, awaiting read-back),
-- cancel_review (Bridge stopped, see reason), tally_cancelled (confirmed in Tally).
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
      when q.verified_at is not null then 'posted'
      when q.send_reserved_at is not null then 'verification_pending'
      when q.review_reason is not null then 'review'
      else 'queued'
    end,
    q.queued_at,
    case
      when q.verified_at is null and q.send_reserved_at is null then q.review_reason
      when q.verified_at is not null and c.status = 'cancelled' and q.tally_cancelled_at is null
        and q.manual_completed_at is null then q.cancel_review_reason
    end
  from public.distribution_posting_queue q
  join public.dist_collections c on c.id = q.collection_id
  left join public.distribution_posting_settings s on s.singleton
  where public.my_role() = 'admin'
    and q.collection_id = any(p_collection_ids);
$$;

revoke all on function public.distribution_collection_posting_status(uuid[])
  from public, anon, authenticated;
grant execute on function public.distribution_collection_posting_status(uuid[])
  to authenticated;

commit;
