-- NABIAD: skip the scheduled Tally summary recompute when the Tally data has not changed (performance P1).
--
-- Why: the Bridge syncs Tally into tally_vouchers / tally_ledgers about once a day (around 18:00 UTC),
-- but cron recomputes the summaries every 10 minutes (tally_snapshot_refresh, 144 runs a day) and every
-- 30 minutes (tally_recon_refresh, 48 runs a day). Measured on production 2026-11-28 .. 2026-12-01
-- (cron.job_run_details): snapshot average 23.1 s, p95 56.7 s, max 85 s; recon average 19.1 s, max 56.7 s.
-- That is about 70 minutes of database time a day, and almost every run produces the same result.
--
-- What changes: each refresh first reads a cheap change signature of its input tables (file node plus
-- the insert/update/delete counters PostgreSQL keeps per table). If the signature equals the one stored
-- at the last full compute, and that compute is less than 6 hours old, it only moves refreshed_at to
-- now() (the stored summary is still exactly what a recompute would produce) and returns in milliseconds.
-- Otherwise it recomputes exactly as before and stores the new signature.
--
-- Safety:
--   * Only tally_vouchers and tally_ledgers feed these summaries (checked against the compute functions
--     on 2026-12-01). They use now() only for a generated_at label, which the readers replace with
--     refreshed_at, so equal inputs give equal results.
--   * The signature is read BEFORE computing, so a write that lands during or just after a compute
--     changes the signature and triggers the next recompute. A write whose counters were lost (server
--     crash before the statistics flush, or a statistics reset) changes the signature too, or is caught
--     by the 6-hour forced recompute.
--   * No change to the Bridge write path, the readers, the app, RLS or any financial table.
--   * The readers still see refreshed_at within 10 / 30 minutes, so nothing new becomes "stale" and
--     no request falls back to the slow live computation.
--
-- Apply: owner approval, Bridge idle, fresh backup first:  select make_backup('manual');
-- Safe to apply twice.
-- Verify afterwards (read-only):
--   select job, computed_at, checked_at, skipped from public.tally_refresh_state;
--   select j.jobname, count(*), round(avg(extract(epoch from d.end_time - d.start_time))::numeric, 2) avg_s
--     from cron.job_run_details d join cron.job j using (jobid)
--    where d.start_time > now() - interval '1 day' group by 1;
-- Rollback: run the "ROLLBACK" block at the end of this file (restores the previous bodies exactly).

create table if not exists public.tally_refresh_state (
  job text primary key,
  sig text not null,
  computed_at timestamptz not null,
  checked_at timestamptz not null,
  skipped bigint not null default 0
);
alter table public.tally_refresh_state enable row level security;
revoke all on public.tally_refresh_state from anon, authenticated;

create or replace function public.tally_input_sig()
returns text language sql stable security definer set search_path = public, pg_catalog as $$
  select string_agg(concat_ws(':', c.relname, pg_relation_filenode(c.oid), pg_stat_get_tuples_inserted(c.oid),
           pg_stat_get_tuples_updated(c.oid), pg_stat_get_tuples_deleted(c.oid)), '|' order by c.relname)
    from pg_class c
   where c.oid in ('public.tally_vouchers'::regclass, 'public.tally_ledgers'::regclass)
$$;
revoke all on function public.tally_input_sig() from public, anon, authenticated;

create or replace function public.tally_snapshot_refresh()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing (see header)
  st record;
begin
  select * into st from tally_refresh_state where job = 'snapshot' for update;
  if found and st.sig = v_sig and st.computed_at > now() - interval '6 hours'
     and (select count(*) from tally_snapshot where key in ('overview_all', 'filters')) = 2 then
    update tally_snapshot set refreshed_at = now() where key in ('overview_all', 'filters');
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'snapshot';
    return;
  end if;
  insert into tally_snapshot(key, data, refreshed_at) values ('overview_all', public.tally_overview_compute(null, null, null, null) || jsonb_build_object('collisions', (
      select jsonb_build_object('identities', count(*), 'identical', count(*) filter (where a.entries = b.entries and a.amount = b.amount and a.vdate = b.vdate and a.vno is not distinct from b.vno))
      from tally_vouchers a join tally_vouchers b on a.guid = b.guid and a.company < b.company where not a.deleted and not b.deleted)), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_snapshot(key, data, refreshed_at) values ('filters', public.tally_filters_compute(), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_refresh_state(job, sig, computed_at, checked_at) values ('snapshot', v_sig, now(), now())
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at;
end $$;

create or replace function public.tally_recon_refresh()
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing (see header)
  st record;
begin
  select * into st from tally_refresh_state where job = 'recon' for update;
  if found and st.sig = v_sig and st.computed_at > now() - interval '6 hours'
     and (select count(*) from tally_snapshot where key in ('balance', 'coverage_7', 'shared')) = 3 then
    update tally_snapshot set refreshed_at = now() where key in ('balance', 'coverage_7', 'shared');
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'recon';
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
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at;
end $$;

revoke all on function public.tally_snapshot_refresh() from public, anon, authenticated;
revoke all on function public.tally_recon_refresh() from public, anon, authenticated;

/* ROLLBACK (copy into the SQL Editor; restores the bodies that were live on 2026-12-01):
create or replace function public.tally_snapshot_refresh()
returns void language plpgsql security definer set search_path = public as $f$
begin
  insert into tally_snapshot(key, data, refreshed_at) values ('overview_all', public.tally_overview_compute(null, null, null, null) || jsonb_build_object('collisions', (
      select jsonb_build_object('identities', count(*), 'identical', count(*) filter (where a.entries = b.entries and a.amount = b.amount and a.vdate = b.vdate and a.vno is not distinct from b.vno))
      from tally_vouchers a join tally_vouchers b on a.guid = b.guid and a.company < b.company where not a.deleted and not b.deleted)), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_snapshot(key, data, refreshed_at) values ('filters', public.tally_filters_compute(), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
end $f$;
create or replace function public.tally_recon_refresh()
returns void language plpgsql security definer set search_path = public as $f$
begin
  insert into tally_snapshot(key, data, refreshed_at) values ('balance', public.tally_balance_compute(null), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  insert into tally_snapshot(key, data, refreshed_at) values ('coverage_7', public.tally_coverage_compute(7), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
  delete from tally_shared_pairs;
  insert into tally_shared_pairs select * from public.tally_shared_pairs_live();
  insert into tally_snapshot(key, data, refreshed_at) values ('shared', jsonb_build_object('pairs', (select count(*) from tally_shared_pairs)), now())
    on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
end $f$;
drop function if exists public.tally_input_sig();
drop table if exists public.tally_refresh_state;
*/
