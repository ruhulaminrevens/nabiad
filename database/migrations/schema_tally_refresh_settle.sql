-- NABIAD: wait until a Bridge sync has settled before recomputing the Tally summaries (performance P1b).
--
-- Why: P1 (schema_tally_snapshot_skip_unchanged.sql) skips the scheduled recompute while tally_vouchers /
-- tally_ledgers are unchanged. The 24-hour acceptance read (2026-12-02, docs/performance/PERF_PLAN.md)
-- met three of four targets but not "full computes per job <= 8 a day" (snapshot 14, recon 9): one Bridge
-- sync writes company by company for 15 to 20 minutes, so two or three consecutive 10-minute snapshot
-- ticks each saw a new signature and each ran a full 20-25 s compute.
--
-- What changes (only the decision at the top of the two refresh functions; the compute bodies are copied
-- unchanged from P1):
--   * Same signature as the last full compute and that compute under 6 hours old: skip (as in P1).
--   * Signature changed, and it is a NEW signature since the last tick: the data is still being written.
--     Remember it and wait one tick (refreshed_at still moves, so readers stay on the stored summary).
--   * Signature changed but equals the one seen at the previous tick: the writes have stopped for a full
--     tick. Compute now.
--   * Never wait longer than 60 minutes after the last full compute: if writes keep coming (posting
--     during the day), compute anyway so the summary is at most about an hour behind.
-- Expected: one full compute per Bridge sync (instead of two or three), plus the 6-hour safety compute.
--
-- Safety:
--   * Same inputs, same compute bodies, same readers; only WHEN a recompute runs changes.
--   * While waiting, the stored summary can lag the newest writes by up to one tick (10 / 30 minutes),
--     never more than 60 minutes after its last full compute. The Bridge sync itself takes 15-20 minutes.
--   * No change to the Bridge, the app, RLS or any financial table. Two nullable columns and one counter
--     are added to tally_refresh_state (no API access, as before).
--
-- Apply: owner approval, Bridge idle, fresh backup first:  select make_backup('manual');
-- Needs schema_tally_snapshot_skip_unchanged.sql (applied 2026-12-01). Safe to apply twice.
-- Verify afterwards (read-only):
--   select job, computed_at, checked_at, skipped, waited, seen_at from public.tally_refresh_state;
-- Rollback: run schema_tally_snapshot_skip_unchanged.sql again (restores the P1 bodies; the extra
-- columns are then unused and harmless).

alter table public.tally_refresh_state add column if not exists seen_sig text;
alter table public.tally_refresh_state add column if not exists seen_at timestamptz;
alter table public.tally_refresh_state add column if not exists waited bigint not null default 0;

-- true = run the full compute now; false = keep the stored summary (the caller moves refreshed_at)
create or replace function public.tally_refresh_should_compute(p_job text, p_sig text, p_rows_ok boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare st record;
begin
  select * into st from tally_refresh_state where job = p_job for update;
  if not found or not p_rows_ok then return true; end if;
  if st.sig = p_sig then
    if st.computed_at > now() - interval '6 hours' then
      update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = p_job;
      return false;
    end if;
    return true;
  end if;
  -- data changed since the last full compute
  if st.seen_sig is distinct from p_sig and st.computed_at > now() - interval '60 minutes' then
    update tally_refresh_state set seen_sig = p_sig, seen_at = now(), checked_at = now(), waited = waited + 1 where job = p_job;
    return false;   -- still being written: wait one tick
  end if;
  return true;      -- settled for a full tick, or the summary is already an hour old
end $$;
revoke all on function public.tally_refresh_should_compute(text, text, boolean) from public, anon, authenticated;

create or replace function public.tally_snapshot_refresh()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing (see P1 header)
begin
  if not public.tally_refresh_should_compute('snapshot', v_sig,
       (select count(*) from tally_snapshot where key in ('overview_all', 'filters')) = 2) then
    update tally_snapshot set refreshed_at = now() where key in ('overview_all', 'filters');
    return;
  end if;
  insert into tally_snapshot(key, data, refreshed_at) values ('overview_all', public.tally_overview_compute(null, null, null, null) || jsonb_build_object('collisions', (
      select jsonb_build_object('identities', count(*), 'identical', count(*) filter (where a.entries = b.entries and a.amount = b.amount and a.vdate = b.vdate and a.vno is not distinct from b.vno))
      from tally_vouchers a join tally_vouchers b on a.guid = b.guid and a.company < b.company where not a.deleted and not b.deleted)), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_snapshot(key, data, refreshed_at) values ('filters', public.tally_filters_compute(), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_refresh_state(job, sig, computed_at, checked_at) values ('snapshot', v_sig, now(), now())
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at,
      seen_sig = null, seen_at = null;
end $$;

create or replace function public.tally_recon_refresh()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing (see P1 header)
begin
  if not public.tally_refresh_should_compute('recon', v_sig,
       (select count(*) from tally_snapshot where key in ('balance', 'coverage_7', 'shared')) = 3) then
    update tally_snapshot set refreshed_at = now() where key in ('balance', 'coverage_7', 'shared');
    return;
  end if;
  insert into tally_snapshot(key, data, refreshed_at) values ('balance', public.tally_balance_compute(null), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_snapshot(key, data, refreshed_at) values ('coverage_7', public.tally_coverage_compute(7), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  delete from tally_shared_pairs;
  insert into tally_shared_pairs select * from public.tally_shared_pairs_live();
  insert into tally_snapshot(key, data, refreshed_at) values ('shared', jsonb_build_object('pairs', (select count(*) from tally_shared_pairs)), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_refresh_state(job, sig, computed_at, checked_at) values ('recon', v_sig, now(), now())
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at,
      seen_sig = null, seen_at = null;
end $$;

revoke all on function public.tally_snapshot_refresh() from public, anon, authenticated;
revoke all on function public.tally_recon_refresh() from public, anon, authenticated;
