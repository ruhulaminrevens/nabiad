-- SQL checks for schema_view_as_audit.sql (throw-away database only). Run by tests/db/run.sh.
create table if not exists public.profiles (id uuid primary key, email text, name text, role text);
create table if not exists public.audit_log (id bigserial primary key, at timestamptz not null default now(), user_id uuid default auth.uid(),
  user_name text, tbl text, action text, row_key text, old jsonb, new jsonb);
\i database/migrations/schema_view_as_audit.sql
\i database/migrations/schema_view_as_audit.sql
insert into public.profiles values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'admin2@test', 'Admin 2', 'admin'),
  ('00000000-0000-0000-0000-000000000005', 'staff@test', 'Staff', 'staff'),
  ('00000000-0000-0000-0000-000000000006', 'boss@test', 'Boss', 'boss');

do $$
declare n int;
begin
  -- Admin can log a start and an end for a Staff user, stamped with the Admin's name
  perform set_config('t.uid', '00000000-0000-0000-0000-00000000000a', true); perform set_config('t.role', 'admin', true);
  perform public.admin_log_view_as('00000000-0000-0000-0000-000000000005', 'view_as_start');
  perform public.admin_log_view_as('00000000-0000-0000-0000-000000000005', 'view_as_end');
  select count(*) into n from public.audit_log where user_name = 'Admin' and tbl = 'users' and row_key = 'staff@test' and new->>'event' in ('view_as_start','view_as_end') and new->>'role' = 'staff';
  if n <> 2 then raise exception 'expected 2 view_as rows, got %', n; end if;

  -- refused: another Admin, oneself, unknown user, bad event
  begin perform public.admin_log_view_as('00000000-0000-0000-0000-00000000000b', 'view_as_start'); raise exception 'admin target allowed'; exception when insufficient_privilege then null; end;
  begin perform public.admin_log_view_as('00000000-0000-0000-0000-00000000000a', 'view_as_start'); raise exception 'self allowed'; exception when insufficient_privilege then null; end;
  begin perform public.admin_log_view_as('00000000-0000-0000-0000-0000000000ff', 'view_as_start'); raise exception 'unknown user allowed'; exception when no_data_found then null; end;
  begin perform public.admin_log_view_as('00000000-0000-0000-0000-000000000005', 'delete_everything'); raise exception 'bad event allowed'; exception when invalid_parameter_value then null; end;

  -- refused: Staff and Boss cannot call it
  perform set_config('t.uid', '00000000-0000-0000-0000-000000000005', true); perform set_config('t.role', 'staff', true);
  begin perform public.admin_log_view_as('00000000-0000-0000-0000-000000000006', 'view_as_start'); raise exception 'staff allowed'; exception when insufficient_privilege then null; end;
  perform set_config('t.uid', '00000000-0000-0000-0000-000000000006', true); perform set_config('t.role', 'boss', true);
  begin perform public.admin_log_view_as('00000000-0000-0000-0000-000000000005', 'view_as_start'); raise exception 'boss allowed'; exception when insufficient_privilege then null; end;

  select count(*) into n from public.audit_log; if n <> 2 then raise exception 'refused calls wrote audit rows (% total)', n; end if;
  raise notice 'view-as audit checks: PASS';
end $$;
