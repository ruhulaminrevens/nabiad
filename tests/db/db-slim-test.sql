-- SQL checks for schema_db_slim.sql (throw-away database only). Run by tests/db/run.sh after party-request-test.sql in
-- the same database (sales logins c1 / c2, staff 0c, Bridge e1, slip table of sales-entry-test.sql). Made-up data only.
\o /dev/null
select set_config('t.role', '', false), set_config('t.uid', '', false);
-- stand-ins for Supabase pieces the stub lacks: Storage, auth.sessions, backups
-- storage.objects comes from sales-role-test.sql (one cheque photo, sales_guard); add the real photo policies
drop policy if exists r on storage.objects;
grant select, insert, delete on storage.objects to authenticated; grant usage, select on all sequences in schema storage to authenticated;
create policy p_photo_read on storage.objects for select to authenticated using (bucket_id = 'cheque-photos' and public.my_role() is not null);
create policy p_photo_ins on storage.objects for insert to authenticated with check (bucket_id = 'cheque-photos' and public.my_role() in ('admin', 'staff'));
delete from storage.objects;
insert into storage.objects(bucket_id, name) values ('cheque-photos', '2026/cheque-1.jpg');
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid, created_at timestamptz, updated_at timestamptz, refreshed_at timestamp);
create table public.backups (id bigserial primary key, at timestamptz not null default now(), kind text, size_rows int, data jsonb);
create or replace function public.nabiad_capture_snapshot(k text) returns bigint language sql as
$$ insert into public.backups(kind) values (k) returning id $$;
-- 12 auto + 3 manual (oldest first) + the purge snapshot
insert into public.backups(at, kind) values (now() - interval '400 days', 'pre2026-purge');
insert into public.backups(at, kind) select now() - (g || ' days')::interval, 'manual' from generate_series(30, 28, -1) g;
insert into public.backups(at, kind) select now() - (g || ' days')::interval, 'auto' from generate_series(12, 1, -1) g;
-- Bridge: 50 dead sessions + 1 from the last hour; a person: one live, one unused for 40 days
insert into auth.sessions(user_id, created_at) select '00000000-0000-0000-0000-0000000000e1', now() - interval '2 days' from generate_series(1, 50);
insert into auth.sessions(user_id, created_at) values ('00000000-0000-0000-0000-0000000000e1', now() - interval '10 minutes');
insert into auth.sessions(user_id, created_at, refreshed_at) values ('00000000-0000-0000-0000-0000000000c1', now() - interval '20 days', now() - interval '1 hour'),
  ('00000000-0000-0000-0000-00000000000c', now() - interval '50 days', now() - interval '40 days');
-- collections: c1 own Pending (d5) and own Approved (d6) of a party in its scope (sales read their collections only there), c2 own Pending (d7)
insert into public.dist_collections(id, date, party_id, party, account, amount, status, user_id)
  values ('00000000-0000-0000-0000-0000000000d5', current_date, '00000000-0000-0000-0000-0000000000b1', 'P', 'Cash', 10, 'pending', '00000000-0000-0000-0000-0000000000c1'),
         ('00000000-0000-0000-0000-0000000000d6', current_date, '00000000-0000-0000-0000-0000000000b1', 'P', 'Cash', 10, 'approved', '00000000-0000-0000-0000-0000000000c1'),
         ('00000000-0000-0000-0000-0000000000d7', current_date, null, 'P', 'Cash', 10, 'pending', '00000000-0000-0000-0000-0000000000c2');

\i database/migrations/schema_db_slim.sql
\i database/migrations/schema_db_slim.sql

create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create function pg_temp.err(sql text) returns text language plpgsql as $$
begin execute sql; return 'none'; exception when others then return sqlerrm; end $$;
create function pg_temp.as_user(u text, r text) returns void language sql as $$
  select set_config('t.uid', u, false), set_config('t.role', r, false), set_config('t.jwt', '{}', false) $$;
\o

-- backups: newest 7 auto/manual + newest manual + purge snapshot
select pg_temp.ok((select count(*) = 9 from public.backups), 'backups pruned to 7 newest + newest manual + purge snapshot');
select pg_temp.ok(exists (select 1 from public.backups where kind = 'pre2026-purge'), 'purge snapshot kept');
select pg_temp.ok((select count(*) = 1 from public.backups where kind = 'manual'), 'newest manual restore point kept even though older than 7 days');
select public.make_backup('manual');
select pg_temp.ok((select count(*) = 8 from public.backups) and (select count(*) = 1 from public.backups where kind = 'manual'), 'make_backup keeps the limit (new manual replaces the old restore point)');

-- sessions
select pg_temp.ok((select count(*) = 2 from auth.sessions), 'dead Bridge sessions and the 40-day-old one removed (2 left)');
select pg_temp.ok(exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000e1' and created_at > now() - interval '1 hour'), 'Bridge session of the last hour kept');
select pg_temp.ok(exists (select 1 from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000c1'), 'a person''s live session kept');
select pg_temp.ok(not has_function_privilege('authenticated', 'public.prune_auth_sessions()', 'execute') and not has_function_privilege('authenticated', 'public.prune_backups()', 'execute'), 'prune functions not callable from the app');

-- slip path rule
select pg_temp.ok(pg_temp.err($$insert into public.dist_collection_slips(collection_id, path) values ('00000000-0000-0000-0000-0000000000d5', 'slips/00000000-0000-0000-0000-0000000000d7/x.jpg')$$) like '%path_check%', 'slip path must be in its own collection folder');
insert into public.dist_collection_slips(collection_id, path, note) values ('00000000-0000-0000-0000-0000000000d5', 'slips/00000000-0000-0000-0000-0000000000d5/1.jpg', 'n');
select pg_temp.ok(exists (select 1 from public.dist_collection_slips where path like 'slips/%'), 'slip saved with a Storage path and no image in the row');

-- Storage rules
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
select pg_temp.ok(pg_temp.err($$insert into storage.objects(bucket_id, name) values ('cheque-photos', 'slips/00000000-0000-0000-0000-0000000000d5/1.jpg')$$) = 'none', 'sales adds a slip photo for its own Pending collection');
select pg_temp.ok(pg_temp.err($$insert into storage.objects(bucket_id, name) values ('cheque-photos', 'slips/00000000-0000-0000-0000-0000000000d6/1.jpg')$$) <> 'none', 'not for its own Approved collection');
select pg_temp.ok(pg_temp.err($$insert into storage.objects(bucket_id, name) values ('cheque-photos', 'slips/00000000-0000-0000-0000-0000000000d7/1.jpg')$$) <> 'none', 'not for another login''s collection');
select pg_temp.ok(pg_temp.err($$insert into storage.objects(bucket_id, name) values ('cheque-photos', '2026/fake.jpg')$$) <> 'none', 'sales cannot add cheque photos');
select pg_temp.ok((select count(*) = 1 from storage.objects), 'sales sees only its own slip, no cheque photo');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales');
select pg_temp.ok((select count(*) = 0 from storage.objects), 'another sales login sees no slip');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
select pg_temp.ok((select count(*) = 2 from storage.objects), 'staff see the slip and the cheque photo');
select pg_temp.ok(pg_temp.err($$insert into storage.objects(bucket_id, name) values ('cheque-photos', 'slips/00000000-0000-0000-0000-0000000000d7/2.jpg')$$) = 'none', 'staff may add a slip to any collection');
reset role;
