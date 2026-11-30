-- Show WHY an approved collection is still waiting to be posted to Tally.
-- The Bridge records a short review reason when it skips a collection before sending
-- (for example: no party ledger mapping). Nothing here sends or changes any voucher.
begin;

alter table public.distribution_posting_queue
  add column if not exists review_reason text,
  add column if not exists review_at timestamptz;

-- Called by the Bridge account that is allowed to process the collection.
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
    and q.verified_at is null and q.send_reserved_at is null;
  return found;
end;
$$;

revoke all on function public.report_distribution_posting_review(uuid, text)
  from public, anon, authenticated;
grant execute on function public.report_distribution_posting_review(uuid, text) to authenticated;

-- Same status as before, plus queued_at and the review reason (admins only).
drop function if exists public.distribution_collection_posting_status(uuid[]);
create function public.distribution_collection_posting_status(p_collection_ids uuid[])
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
        case when q.manual_completed_at is null then 'manual_pending' else 'manual_complete' end
      when q.verified_at is not null then 'posted'
      when q.send_reserved_at is not null then 'verification_pending'
      when q.review_reason is not null then 'review'
      else 'queued'
    end,
    q.queued_at,
    case when q.verified_at is null and q.send_reserved_at is null then q.review_reason end
  from public.distribution_posting_queue q
  join public.dist_collections c on c.id = q.collection_id
  where public.my_role() = 'admin'
    and q.collection_id = any(p_collection_ids);
$$;

revoke all on function public.distribution_collection_posting_status(uuid[])
  from public, anon, authenticated;
grant execute on function public.distribution_collection_posting_status(uuid[])
  to authenticated;

commit;
