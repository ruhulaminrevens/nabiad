-- New party collections that are stuck in "Tally · Review needed — A distinct Distribution party ledger mapping is required".
-- Follow-up to schema_tally_posting_reliability_v1.sql (migration 47) and schema_party_requests.sql (54).
--
-- Why it happened (2026-12-20, a new party made on the Parties page):
--   * The Bridge knew a party's Tally ledger only from distribution_party_ledgers in config.json on the Tally PC.
--     A party made on the Parties page (or a party request whose ledger was already in Tally) never got a line
--     there, so its approved collection stopped with the review reason above.
--   * The review row could not be fixed in the app: editing was refused ("being sent to Tally") although nothing
--     had been sent, and the cancelled row had no Delete button.
--   * Approving the same collection again kept the first approval's snapshot in the posting queue, so even with a
--     mapping the Bridge could never reserve it.
--
-- What this file does (no Tally voucher is touched; nothing already posted changes):
--   1. distribution_party_ledger_map: the Admin can choose a party's Distribution ledger in the app.
--      distribution_party_ledger_for(party) gives the Bridge (1.8.2+) that ledger, or else the one Distribution
--      ledger whose name is exactly the party's name (the rule config.json and New party requests already follow).
--      config.json lines still come first; the Bridge still checks the ledger in TallyPrime before posting.
--   2. set_distribution_party_ledger / distribution_party_ledger_choices for the Admin's "Map ledger" window.
--      Saving clears the review reason of that party's not-yet-sent collections, so the Bridge tries them again.
--   3. A collection that was never sent to Tally (no send reserved) may be edited again; the queue snapshot follows
--      every edit and every new approval of a not-yet-sent collection, and its old review reason is cleared.
--   4. Posting status 'idle' for a pending or cancelled collection that was never sent (no misleading chip).
--
-- Rollback: drop trigger refresh_unsent_distribution_posting on public.dist_collections;
--   re-run schema_tally_posting_reliability_v1.sql and schema_distribution_posting_automatic.sql;
--   drop function public.distribution_party_ledger_for(uuid), public.set_distribution_party_ledger(uuid, text),
--   public.distribution_party_ledger_choices(uuid); drop table public.distribution_party_ledger_map.
begin;

do $$
begin
  if to_regclass('public.dist_collections') is null or to_regclass('public.dist_parties') is null
     or to_regclass('public.distribution_posting_queue') is null
     or to_regclass('public.distribution_posting_settings') is null
     or to_regclass('public.distribution_posting_correction_approvals') is null
     or to_regclass('public.tally_ledgers') is null then
    raise exception 'Preflight failed: run the Distribution posting migrations (up to schema_tally_posting_reliability_v1.sql) first.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Party -> Distribution ledger chosen by the Admin
-- ---------------------------------------------------------------------------
create table if not exists public.distribution_party_ledger_map (
  party_id uuid primary key references public.dist_parties(id) on delete cascade,
  ledger text not null check (length(btrim(ledger)) between 1 and 200),
  mapped_by uuid,
  mapped_at timestamptz not null default now()
);
create unique index if not exists distribution_party_ledger_map_ledger on public.distribution_party_ledger_map (lower(btrim(ledger)));
alter table public.distribution_party_ledger_map enable row level security;
drop policy if exists sales_guard on public.distribution_party_ledger_map;
create policy sales_guard on public.distribution_party_ledger_map as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales') with check ((select public.my_role()) is distinct from 'sales');
revoke all on public.distribution_party_ledger_map from public, anon, authenticated;  -- read and write only through the functions below

do $$
begin
  if to_regprocedure('public.audit_trg()') is not null then
    execute 'drop trigger if exists audit_party_ledger_map on public.distribution_party_ledger_map';
    execute 'create trigger audit_party_ledger_map after insert or update or delete on public.distribution_party_ledger_map
             for each row execute function public.audit_trg()';
  end if;
end $$;

-- The ledger the Bridge should use for a party: the Admin's choice, else the one Distribution ledger with the
-- party's exact name (case and outer spaces ignored). Never the debit ledger. NULL when there is none or several.
create or replace function public.distribution_party_ledger_for(p_party_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select case when public.is_tally_bridge() or public.my_role() = 'admin' then coalesce(
    (select m.ledger from public.distribution_party_ledger_map m where m.party_id = p_party_id),
    (select min(l.name) from public.tally_ledgers l join public.dist_parties p on p.id = p_party_id
     where l.company = 'Nabiad Distribution Ltd.'
       and lower(btrim(l.name)) = lower(btrim(p.name))
       and lower(btrim(l.name)) <> lower('Nabiad-Cash & Bank')
     having count(*) = 1)
  ) end;
$$;
revoke all on function public.distribution_party_ledger_for(uuid) from public, anon, authenticated;
grant execute on function public.distribution_party_ledger_for(uuid) to authenticated;

-- Ledgers the Admin can pick for a party (exact-name match first).
create or replace function public.distribution_party_ledger_choices(p_party_id uuid)
returns table (name text, parent text, exact boolean, current boolean)
language sql stable security definer set search_path = ''
as $$
  select l.name, l.parent,
         lower(btrim(l.name)) = lower(btrim(p.name)),
         lower(btrim(l.name)) = lower(btrim(coalesce(public.distribution_party_ledger_for(p_party_id), '')))
  from public.tally_ledgers l
  left join public.dist_parties p on p.id = p_party_id
  where public.my_role() = 'admin'
    and l.company = 'Nabiad Distribution Ltd.'
    and lower(btrim(l.name)) <> lower('Nabiad-Cash & Bank')
  order by 3 desc, 4 desc, l.name;
$$;
revoke all on function public.distribution_party_ledger_choices(uuid) from public, anon, authenticated;
grant execute on function public.distribution_party_ledger_choices(uuid) to authenticated;

-- Admin saves (or with an empty ledger removes) the choice. The party's collections that were never sent and wait
-- with a review reason are tried again by the Bridge.
create or replace function public.set_distribution_party_ledger(p_party_id uuid, p_ledger text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  wanted text := nullif(btrim(coalesce(p_ledger, '')), '');
  found_name text;
  n int;
begin
  if public.my_role() is distinct from 'admin' then
    raise exception 'শুধু Admin party ledger ঠিক করতে পারেন। / Only an Admin can map a party ledger.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.dist_parties where id = p_party_id) then
    raise exception 'Party পাওয়া যায়নি। / Party not found.' using errcode = 'P0002';
  end if;
  if wanted is null then
    delete from public.distribution_party_ledger_map where party_id = p_party_id;
  else
    select min(l.name), count(*) into found_name, n from public.tally_ledgers l
    where l.company = 'Nabiad Distribution Ltd.' and lower(btrim(l.name)) = lower(wanted);
    if n <> 1 or lower(found_name) = lower('Nabiad-Cash & Bank') then
      raise exception 'এই নামের ledger Nabiad Distribution Ltd.-এ (Tally) পাওয়া যায়নি। আগে Tally sync হতে দিন। / No such ledger in Nabiad Distribution Ltd. (Tally). Let the Tally sync run first.'
        using errcode = 'P0001';
    end if;
    if exists (select 1 from public.distribution_party_ledger_map m
               where lower(btrim(m.ledger)) = lower(found_name) and m.party_id <> p_party_id) then
      raise exception 'এই ledger আরেকটি party-র সাথে যুক্ত। / This ledger is already mapped to another party.' using errcode = '23505';
    end if;
    insert into public.distribution_party_ledger_map (party_id, ledger, mapped_by, mapped_at)
    values (p_party_id, found_name, auth.uid(), now())
    on conflict (party_id) do update set ledger = excluded.ledger, mapped_by = excluded.mapped_by, mapped_at = excluded.mapped_at;
  end if;
  update public.distribution_posting_queue q set review_reason = null, review_at = null
  from public.dist_collections c
  where c.id = q.collection_id and c.party_id = p_party_id
    and q.verified_at is null and q.send_reserved_at is null and q.review_reason is not null;
  return public.distribution_party_ledger_for(p_party_id);
end;
$$;
revoke all on function public.set_distribution_party_ledger(uuid, text) from public, anon, authenticated;
grant execute on function public.set_distribution_party_ledger(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3a. A new approval of a collection that was never sent replaces the queued snapshot (was: kept the first one,
--     so the Bridge could never reserve it after Cancel -> Pending -> Approve).
-- ---------------------------------------------------------------------------
create or replace function public.queue_distribution_collection_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.distribution_posting_queue (collection_id, snapshot)
  select new.id, jsonb_build_object(
    'id', new.id, 'date', new.date, 'party_id', new.party_id,
    'amount', new.amount, 'account', new.account, 'created_at', new.created_at,
    'approved_at', new.decided_at
  )
  from public.distribution_posting_settings s
  where s.eligible_from is not null
    and (s.automatic_enabled or new.id = s.pilot_collection_id)
    and new.created_at >= s.eligible_from
    and new.decided_at >= new.created_at
  on conflict (collection_id) do update
    set snapshot = excluded.snapshot, review_reason = null, review_at = null
    where public.distribution_posting_queue.send_reserved_at is null
      and public.distribution_posting_queue.verified_at is null;
  return new;
end;
$$;
revoke all on function public.queue_distribution_collection_approval() from public, anon, authenticated;

-- 3b. An edit of a collection that was never sent keeps the queue snapshot equal to the row and clears the old reason.
create or replace function public.refresh_unsent_distribution_posting()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.distribution_posting_queue q
  set snapshot = jsonb_build_object(
        'id', new.id, 'date', new.date, 'party_id', new.party_id,
        'amount', new.amount, 'account', new.account, 'created_at', new.created_at,
        'approved_at', new.decided_at),
      review_reason = null, review_at = null
  where q.collection_id = new.id and q.send_reserved_at is null and q.verified_at is null;
  return null;
end;
$$;
revoke all on function public.refresh_unsent_distribution_posting() from public, anon, authenticated;

drop trigger if exists refresh_unsent_distribution_posting on public.dist_collections;
create trigger refresh_unsent_distribution_posting
after update of date, party_id, amount, account on public.dist_collections
for each row
when ((new.date, new.party_id, new.amount, new.account) is distinct from (old.date, old.party_id, old.amount, old.account))
execute function public.refresh_unsent_distribution_posting();

-- 3c. Same guard as migration 47, except that a collection never sent to Tally (no send reserved) may be edited.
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

  -- Never sent to Tally: nothing to keep in step; the queue snapshot follows the edit (refresh_unsent_distribution_posting).
  if posting.send_reserved_at is null and posting.verified_at is null then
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
-- 4. Posting status: 'idle' for a pending / cancelled collection that was never sent (otherwise as migration 47).
-- ---------------------------------------------------------------------------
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
      when c.status <> 'approved' then 'idle'
      when q.review_reason is not null then 'review'
      else 'queued'
    end,
    q.queued_at,
    case
      when q.verified_at is null and (q.send_reserved_at is not null or c.status = 'approved') then q.review_reason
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
revoke all on function public.distribution_collection_posting_status(uuid[]) from public, anon, authenticated;
grant execute on function public.distribution_collection_posting_status(uuid[]) to authenticated;

commit;
