-- NABIAD: do not write a Tally voucher again when nothing in it changed.
--
-- Why: the nightly sync reads about two months again and sends every voucher, changed or not. Each one was written
-- as a new row version only to move synced_at. Measured 2026-12-30: about 66,000 such writes a day on 337,000
-- vouchers; tally_vouchers takes 252 MB, of which about a third is space left behind by old versions.
--
-- What this does (no existing row changes when the file is run):
--   1. Trigger tally_vouchers_skip_same: an update that changes nothing except synced_at is dropped. The whole row is
--      compared, not only alter_id, because a ledger renamed in Tally changes the names inside a voucher and leaves its
--      alter_id as it was. New vouchers, edits, cancels, deletes and renames are written as before, and a column
--      added later is compared too.
--   2. synced_at now means "last time this voucher arrived new or changed". The app's "last synced" time of a company
--      (tally_bi_company.last_synced_at) therefore also counts the last successful sync run (tally_sync_runs), and a
--      rebuild never moves it back. It also moves when the summary itself did not have to be rebuilt.
-- Side effect, wanted: a sync that brings nothing new no longer makes the Tally summaries compute again.
--
-- The Bridge needs no update. Needs schema_tally_live_sync.sql. Safe to run twice.
-- Run after a backup, not during a nightly sync: select make_backup('manual');
-- Verify (read-only):
--   select tgname from pg_trigger where tgrelid = 'public.tally_vouchers'::regclass and not tgisinternal;   -- tally_vouchers_skip_same
--   select company, last_synced_at from public.tally_bi_company order by 1;            -- the morning after: last night
--   select n_tup_upd from pg_stat_user_tables where relname = 'tally_vouchers';        -- hardly grows over a night
-- Rollback:
--   drop trigger tally_vouchers_skip_same on public.tally_vouchers; drop function public.tally_voucher_skip_same();
--   run the tally_bi_refresh() part of schema_tally_live_sync.sql again; drop function public.tally_bi_mark_synced();
begin;
set local lock_timeout = '5s';   -- a running sync: stop and try again later rather than hold up the Bridge

create or replace function public.tally_voucher_skip_same()
returns trigger language plpgsql set search_path = '' as $$
declare same public.tally_vouchers := new;
begin
  same.synced_at := old.synced_at;
  if same is not distinct from old then return null; end if;   -- null = leave the stored row as it is
  return new;
end $$;
revoke all on function public.tally_voucher_skip_same() from public, anon, authenticated;

drop trigger if exists tally_vouchers_skip_same on public.tally_vouchers;
create trigger tally_vouchers_skip_same before update on public.tally_vouchers
  for each row execute function public.tally_voucher_skip_same();

-- "last synced" of each company: never older than its last successful sync run
create or replace function public.tally_bi_mark_synced()
returns void language sql security definer set search_path = public as $$
  update tally_bi_company b set last_synced_at = r.at
    from (select company, max(finished_at) as at from tally_sync_runs where ok group by company) r
   where r.company = b.company and r.at > coalesce(b.last_synced_at, '-infinity');
$$;
revoke all on function public.tally_bi_mark_synced() from public, anon, authenticated;

-- schema_tally_live_sync.sql body; new: tally_bi_mark_synced() and "seen".
create or replace function public.tally_bi_refresh(p_force boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing, so a write during the build triggers the next one
  st record;
  seen jsonb;   -- company -> last_synced_at before the rebuild
begin
  if not pg_try_advisory_xact_lock(hashtext('tally_bi_refresh')) then return; end if;
  select * into st from tally_refresh_state where job = 'group_bi' for update;
  if not p_force and found and st.sig = v_sig and st.computed_at > now() - interval '24 hours' then
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'group_bi';
    perform tally_bi_mark_synced();
    return;
  end if;
  -- live sync is keeping the changed months current: no full rebuild more often than every 3 hours,
  -- unless a nightly or manual sync has finished since the last one
  if not p_force and st.computed_at > now() - interval '3 hours'
     and exists (select 1 from tally_refresh_state where job = 'live' and computed_at > now() - interval '20 minutes')
     and not exists (select 1 from tally_sync_runs where finished_at > st.computed_at) then
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'group_bi';
    perform tally_bi_mark_synced();
    return;
  end if;
  delete from tally_ledger_month;
  insert into tally_ledger_month (company, ledger, m, dr, cr, n)
  select v.company, x->>'ledger', date_trunc('month', v.vdate)::date,
         coalesce(sum(-(x->>'amount')::numeric) filter (where (x->>'amount')::numeric < 0), 0),
         coalesce(sum((x->>'amount')::numeric) filter (where (x->>'amount')::numeric > 0), 0),
         count(*)
    from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) x
   where not v.deleted and not v.cancelled and v.vdate is not null and jsonb_typeof(v.entries) = 'array'
     and not public.tally_bi_non_accounting(v.vtype)
     and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'
   group by 1, 2, 3;
  select coalesce(jsonb_object_agg(company, last_synced_at), '{}') into seen from tally_bi_company;
  delete from tally_bi_company;
  insert into tally_bi_company (company, last_vdate, first_vdate, last_synced_at, vouchers)
  select company, max(vdate) filter (where not deleted and not cancelled), min(vdate) filter (where not deleted and not cancelled),
         greatest(max(synced_at), (seen->>company)::timestamptz), count(*) filter (where not deleted and not cancelled)
    from tally_vouchers group by company;
  perform tally_bi_mark_synced();
  insert into tally_refresh_state (job, sig, computed_at, checked_at) values ('group_bi', v_sig, now(), now())
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at;
end $$;
revoke all on function public.tally_bi_refresh(boolean) from public, anon, authenticated;

commit;
