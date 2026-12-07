-- NABIAD: keep the database light (v6.257). Owner request 2026-12-07: images and files must not make the database heavy.
--
-- What it does:
--   1. Deposit slip photos move out of the database into Storage (bucket cheque-photos, folder slips/<collection id>/,
--      already in the nightly off-site Storage backup). dist_collection_slips keeps only the file path and the note;
--      the old base64 column stays readable for any slip saved before this version.
--      Storage rules: Admin / Staff / Boss read every slip; a Sales login reads and adds slips only for its own
--      collections and adds only while the collection is Pending. Nothing else in Storage opens for Sales.
--   2. Backups inside the database: make_backup() keeps the newest 7 daily / manual snapshots (plus the newest manual
--      one, the restore point taken before a migration). Older copies live in the off-site backup (30 daily +
--      13 monthly). Other kinds (the pre-2026 purge snapshot) are never removed. Applied once now.
--   3. Sign-in sessions: the Tally Bridge signs in again and again and never refreshes, which left ~19,600 dead rows in
--      auth.sessions (+ refresh tokens, MFA claims). prune_auth_sessions() removes Bridge sessions older than 1 day and
--      any session unused for 30 days; a daily cron job (03:30 UTC) runs it. Applied once now. People's live sign-ins
--      are not touched.
--
-- Needs schema_party_requests.sql (54). Safe to run twice.
-- Run after a backup: select make_backup('manual');
-- Optional afterwards, to hand the freed space back (run alone, takes a few seconds):
--   vacuum full public.backups;
-- Verify (read-only):
--   select count(*) from public.backups;                                                    -- about 8 (7 + purge)
--   select count(*) from auth.sessions;                                                     -- a few dozen
--   select jobname, schedule from cron.job where jobname = 'auth_session_prune';
--   select policyname from pg_policies where schemaname = 'storage' and policyname like 'dslip%';
-- Rollback:
--   select cron.unschedule('auth_session_prune'); drop function public.prune_auth_sessions();
--   drop policy dslip_insert on storage.objects; then run the storage block of schema_sales_role.sql (section 3) again;
--   run make_backup() from schema_admin_restore.sql again; alter table public.dist_collection_slips drop column path;
begin;

-- 1) deposit slips: path to a Storage file instead of the image in the row ------------------------------------------
alter table public.dist_collection_slips add column if not exists path text;
alter table public.dist_collection_slips drop constraint if exists dist_collection_slips_path_check;
alter table public.dist_collection_slips add constraint dist_collection_slips_path_check
  check (path is null or (length(path) <= 200 and path ~ ('^slips/' || collection_id::text || '/[A-Za-z0-9._-]+$')));

do $$
begin
  if to_regclass('storage.objects') is not null then
    -- Sales may touch only slips of their own collections (adding only while Pending); everything else stays closed
    execute 'drop policy if exists sales_guard on storage.objects';
    execute $p$create policy sales_guard on storage.objects as restrictive for all to authenticated
      using ((select public.my_role()) is distinct from 'sales'
             or (bucket_id = 'cheque-photos' and split_part(name, '/', 1) = 'slips'
                 and exists (select 1 from public.dist_collections c
                             where c.id::text = split_part(name, '/', 2) and c.user_id = (select auth.uid()))))
      with check ((select public.my_role()) is distinct from 'sales'
             or (bucket_id = 'cheque-photos' and split_part(name, '/', 1) = 'slips'
                 and exists (select 1 from public.dist_collections c
                             where c.id::text = split_part(name, '/', 2) and c.user_id = (select auth.uid()) and c.status = 'pending')))$p$;
    -- who may add a slip file (cheque photos keep their own rules)
    execute 'drop policy if exists dslip_insert on storage.objects';
    execute $p$create policy dslip_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'cheque-photos' and split_part(name, '/', 1) = 'slips'
        and exists (select 1 from public.dist_collections c where c.id::text = split_part(name, '/', 2)
                    and ((select public.my_role()) in ('admin', 'staff')
                         or (c.user_id = (select auth.uid()) and c.status = 'pending'))))$p$;
  end if;
end $$;

-- 2) backups inside the database: newest 7 (+ newest manual restore point) ------------------------------------------
create or replace function public.make_backup(k text default 'auto') returns bigint
language plpgsql security definer set search_path = '' as $$
declare bid bigint;
begin
  if (auth.uid() is not null or current_setting('role', true) = 'authenticated')
    and public.my_role() is distinct from 'admin' then
    raise exception 'admin_only' using errcode = '42501';
  end if;
  bid := public.nabiad_capture_snapshot(k);
  perform public.prune_backups();
  return bid;
end $$;

create or replace function public.prune_backups() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  delete from public.backups b
   where b.kind in ('auto', 'manual')
     and b.id not in (select x.id from public.backups x where x.kind in ('auto', 'manual') order by x.at desc, x.id desc limit 7)
     and b.id is distinct from (select x.id from public.backups x where x.kind = 'manual' order by x.at desc, x.id desc limit 1);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.prune_backups() from public, anon, authenticated;
select public.prune_backups();

-- 3) dead sign-in sessions ----------------------------------------------------------------------------------------
create or replace function public.prune_auth_sessions() returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := 0; m integer := 0;
begin
  if to_regclass('auth.sessions') is null then return 0; end if;
  -- the Bridge signs in with a password each time and never refreshes: its sessions are dead after an hour
  delete from auth.sessions s
   where s.user_id in (select u.user_id from public.tally_bridge_users u)
     and s.refreshed_at is null and s.created_at < now() - interval '1 day';
  get diagnostics n = row_count;
  -- anybody's session unused for 30 days
  delete from auth.sessions s where coalesce(s.refreshed_at, s.updated_at, s.created_at) < now() - interval '30 days';
  get diagnostics m = row_count;
  return n + m;
end $$;
revoke all on function public.prune_auth_sessions() from public, anon, authenticated;
select public.prune_auth_sessions();

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'auth_session_prune';
    perform cron.schedule('auth_session_prune', '30 3 * * *', 'select public.prune_auth_sessions()');
  end if;
end $$;

commit;
notify pgrst, 'reload schema';
