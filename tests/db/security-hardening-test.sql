-- Isolated PostgreSQL tests for schema_security_hardening_v1.sql (synthetic data only).
-- Runs against a throw-away database seeded from tests/db/supabase-stub.sql.

-- Minimal stand-in tables matching production schema for security hardening checks
create table if not exists public.profiles (
  id uuid primary key,
  email text not null,
  name text not null,
  role text not null,
  active boolean not null default true
);
alter table public.profiles enable row level security;
grant select on public.profiles to authenticated;

create table if not exists public.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  user_id uuid default auth.uid(),
  user_name text,
  tbl text not null,
  action text not null,
  row_key text,
  old jsonb,
  new jsonb
);
alter table public.audit_log enable row level security;

alter table public.dist_collections add column if not exists entered_by text;
create table if not exists public.cheques (id uuid primary key, code text, chq_no text);

create table if not exists public.user_avatars (
  user_id uuid primary key,
  img text not null check (img like 'data:image/%' and length(img) <= 150000),
  updated_at timestamptz not null default now()
);
alter table public.user_avatars enable row level security;
grant select on public.user_avatars to authenticated;

create table if not exists public.reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  for_role text not null default 'me',
  title text not null
);
alter table public.reminders enable row level security;
grant select, insert, update, delete on public.reminders to authenticated;

create table if not exists public.push_subs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  endpoint text not null unique
);
alter table public.push_subs enable row level security;
grant select, insert, update, delete on public.push_subs to authenticated;

-- Apply migration TWICE to verify idempotency
\i database/migrations/schema_security_hardening_v1.sql
\i database/migrations/schema_security_hardening_v1.sql

-- Attach audit trigger to dist_collections to test SEC-04
drop trigger if exists trg_audit_sec_test on public.dist_collections;
create trigger trg_audit_sec_test
  after insert or update or delete on public.dist_collections
  for each row execute function public.audit_trg();

-- Seed synthetic users: active admin, active staff, inactive user
insert into public.profiles(id, email, name, role, active) values
  ('11111111-1111-1111-1111-111111111111', 'admin@test.local', 'Admin Test', 'admin', true),
  ('22222222-2222-2222-2222-222222222222', 'staff@test.local', 'Staff Test', 'staff', true),
  ('33333333-3333-3333-3333-333333333333', 'inactive@test.local', 'Inactive Test', 'staff', false)
on conflict (id) do nothing;

-- Seed an old audit row (120 days ago) and a recent audit row (5 days ago)
insert into public.audit_log(user_name, tbl, action, row_key, at) values
  ('Admin Test', 'cheques', 'insert', 'OLD-1', now() - interval '120 days'),
  ('Admin Test', 'cheques', 'insert', 'NEW-1', now() - interval '5 days');

-- SEC-01: XSS avatar payloads rejected; valid base64 JPEG accepted
do $$
declare blocked int := 0;
begin
  perform set_config('t.uid', '22222222-2222-2222-2222-222222222222', true);
  perform set_config('t.role', 'staff', true);
  begin
    perform public.set_my_avatar('data:image/png" onerror="alert(1)');
  exception when others then blocked := blocked + 1;
  end;
  begin
    perform public.set_my_avatar('data:image/svg+xml;base64,PHN2Zz4=');
  exception when others then blocked := blocked + 1;
  end;
  if blocked <> 2 then raise exception 'SEC-01 FAIL: expected 2 blocked XSS payloads, got %', blocked; end if;

  perform public.set_my_avatar('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  if not exists (select 1 from public.user_avatars where user_id = '22222222-2222-2222-2222-222222222222') then
    raise exception 'SEC-01 FAIL: valid JPEG avatar not saved';
  end if;
  raise notice 'PASS: SEC-01 strict base64 jpeg/png/webp allowlist blocks XSS/SVG and accepts valid JPEG';
end $$;

-- SEC-04: entered_by = 'Old file (Foysal)' is now audited (backdoor removed)
do $$
declare before_n int; after_n int;
begin
  perform set_config('t.uid', '22222222-2222-2222-2222-222222222222', true);
  perform set_config('t.role', 'staff', true);
  select count(*) into before_n from public.audit_log where tbl = 'dist_collections';
  insert into public.dist_collections(id, date, party, amount, status, entered_by)
    values (gen_random_uuid(), '2026-11-20', 'Synthetic Party', 1000, 'pending', 'Old file (Foysal)');
  select count(*) into after_n from public.audit_log where tbl = 'dist_collections';
  if after_n <> before_n + 1 then
    raise exception 'SEC-04 FAIL: Old file (Foysal) bypassed audit_trg (before=%, after=%)', before_n, after_n;
  end if;
  raise notice 'PASS: SEC-04 audit_trg records rows even when entered_by = Old file (Foysal)';
end $$;

-- SEC-06: deactivated user (my_role() = NULL) sees ONLY own profile and 0 avatars; active staff sees directory
set role authenticated;
do $$
declare prof_n int; ava_n int;
begin
  perform set_config('t.uid', '33333333-3333-3333-3333-333333333333', true);
  perform set_config('t.role', '', true);
  select count(*) into prof_n from public.profiles;
  select count(*) into ava_n from public.user_avatars;
  if prof_n <> 1 or ava_n <> 0 then
    raise exception 'SEC-06 FAIL: inactive user saw prof=% ava=%', prof_n, ava_n;
  end if;

  perform set_config('t.uid', '22222222-2222-2222-2222-222222222222', true);
  perform set_config('t.role', 'staff', true);
  select count(*) into prof_n from public.profiles;
  select count(*) into ava_n from public.user_avatars;
  if prof_n < 3 or ava_n <> 1 then
    raise exception 'SEC-06 FAIL: active staff saw prof=% ava=%', prof_n, ava_n;
  end if;
  raise notice 'PASS: SEC-06 inactive users cannot enumerate profiles or user_avatars';
end $$;
reset role;

-- SEC-07: clear_audit enforces 90-day retention floor; older than 90d succeeds for admin
do $$
declare refused boolean := false; cleared int;
begin
  perform set_config('t.uid', '11111111-1111-1111-1111-111111111111', true);
  perform set_config('t.role', 'admin', true);
  begin
    perform public.clear_audit(now() - interval '10 days');
  exception when others then refused := true;
  end;
  if not refused then raise exception 'SEC-07 FAIL: clear_audit allowed wiping <90d rows'; end if;

  cleared := public.clear_audit(now() - interval '91 days');
  if cleared < 1 then raise exception 'SEC-07 FAIL: clear_audit failed to clear >90d row'; end if;
  if not exists (select 1 from public.audit_log where row_key = 'NEW-1') then
    raise exception 'SEC-07 FAIL: recent row was unexpectedly deleted';
  end if;
  raise notice 'PASS: SEC-07 clear_audit enforces 90-day retention floor';
end $$;

-- SEC-13: touch_updated_at has pinned empty search_path
do $$
declare cfg text[];
begin
  select proconfig into cfg from pg_proc where proname = 'touch_updated_at' and pronamespace = 'public'::regnamespace;
  if cfg is null or not ('search_path=""' = any(cfg) or 'search_path=' = any(cfg)) then
    raise exception 'SEC-13 FAIL: touch_updated_at missing SET search_path = empty (got %)', cfg;
  end if;
  raise notice 'PASS: SEC-13 touch_updated_at pins search_path = empty';
end $$;
