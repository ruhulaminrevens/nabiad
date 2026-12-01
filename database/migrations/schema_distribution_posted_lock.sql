-- Lock Distribution collections that are in Tally posting, in the database itself.
-- Follow-up to schema_distribution_posting_cancel.sql and schema_distribution_posting_correction_auto.sql.
--
-- Until now only the app stopped these changes; a direct API call could still make them.
-- Applying this file changes nothing in Tally and no stored row. It only refuses, for a
-- collection that has a Tally posting row:
-- * Delete, unless the collection is cancelled and its Tally voucher is cancelled
--   (or the manual Tally step is marked complete). Same rule as the app (v6.204, v6.207).
-- * Moving an approved collection back to Pending or Hold. Cancel is the way out, so the
--   Bridge cancels the voucher.
-- * Changing date, party, amount or account, except when all of these hold (the approved
--   Edit -> Tally path of v6.209):
--     the voucher is posted and verified, the collection stays approved, the user is an
--     Admin, the party is still chosen from the list, and no Tally update for the current
--     voucher revision is in progress or waiting for review.
-- Remarks and other columns are not affected. Cancel, undo Cancel within the wait, the
-- Bridge's posting, correction and cancel functions, and backup restore keep working.
--
-- Owner maintenance from the Supabase SQL Editor (never through the app or the API):
--   begin; set local nabiad.allow_posted_change = 'on'; <your statement>; commit;
-- Rollback:
--   drop trigger if exists guard_distribution_posted_collection on public.dist_collections;
begin;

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
    if old.status = 'cancelled' and posting.verified_at is not null
       and (posting.tally_cancelled_at is not null or posting.manual_completed_at is not null) then
      return old;
    end if;
    raise exception 'এই collection Tally posting-এ আছে, তাই মুছে ফেলা যাবে না। আগে Cancel করুন; Tally voucher বাতিল হলে বা হাতে ব্যবস্থা সম্পন্ন হলে Admin মুছতে পারবেন। / This collection is in Tally posting, so it cannot be deleted. Cancel it first; an Admin can delete it once the Tally voucher is cancelled or the manual Tally step is complete.'
      using errcode = 'P0001';
  end if;

  if old.status = 'approved' and new.status not in ('approved', 'cancelled') then
    raise exception 'এই collection Tally posting-এ আছে, তাই Pending বা Hold-এ ফেরানো যাবে না। Cancel ব্যবহার করুন। / This collection is in Tally posting, so it cannot go back to Pending or Hold. Use Cancel instead.'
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

drop trigger if exists guard_distribution_posted_collection on public.dist_collections;
create trigger guard_distribution_posted_collection
before update or delete on public.dist_collections
for each row
execute function public.guard_distribution_posted_collection();

commit;
