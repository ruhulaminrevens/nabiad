-- SQL checks for schema_account_requests.sql (throw-away database only, synthetic data). Run by tests/db/run.sh after supabase-stub.sql.
\o /dev/null
create table public.profiles (id uuid primary key, email text, name text, role text, active boolean not null default true);
create table public.audit_log (id bigserial primary key, user_name text, tbl text, action text, row_key text, old jsonb, new jsonb);
create table auth.users (id uuid primary key, email text);
-- stand-in for the real admin_create_user (schema_sales_role.sql): same checks, no auth internals
create function public.admin_create_user(p_email text, p_password text, p_name text, p_role text) returns uuid language plpgsql security definer set search_path = public, auth as $$
declare uid uuid := gen_random_uuid();
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  if length(coalesce(p_password, '')) < 10 then raise exception 'weak_password'; end if;
  if p_role not in ('admin', 'staff', 'boss', 'sales') then raise exception 'bad_role'; end if;
  if exists (select 1 from auth.users where lower(email) = p_email) then raise exception 'email_exists'; end if;
  insert into auth.users values (uid, p_email); insert into public.profiles(id, email, name, role) values (uid, p_email, p_name, p_role);
  return uid;
end $$;
\i database/migrations/schema_account_requests.sql
\i database/migrations/schema_account_requests.sql
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1', 'Admin@test.example');
insert into public.profiles values ('00000000-0000-0000-0000-0000000000a1', 'admin@test.example', 'Synthetic Admin', 'admin');
grant usage on schema public, auth to anon, authenticated;

create function pg_temp.fails(q text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm not like '%' || want || '%' then raise exception 'FAIL: % gave "%", expected "%"', q, sqlerrm, want; end if; return; end;
  raise exception 'FAIL: not refused: %', q;
end $$;

set role anon;
select public.request_account('  New   Person ', ' New.Person@Test.example ', '+880 1700-000000');
select public.request_account('New Person', 'new.person@test.example', '01700000000');   -- same email again: silent, kept as 'known'
select public.request_account('Someone', 'admin@test.example', '01700000000');           -- has a login: silent, kept as 'known'
reset role;
do $$ declare r public.account_requests; begin
  if (select array_agg(status order by status) from public.account_requests) <> array['known', 'known', 'pending'] then raise exception 'FAIL: rows'; end if;
  select * into r from public.account_requests where status = 'pending';
  if (r.name, r.email, r.phone, r.status) is distinct from ('New Person', 'new.person@test.example', '+8801700000000', 'pending') then raise exception 'FAIL: row %', r; end if;
  raise notice 'PASS: a visitor can ask once; a known email gets the same silent answer';
end $$;

set role anon;
do $$ begin
  perform pg_temp.fails($q$select public.request_account('x', 'a@b.co', '01700000000')$q$, 'bad_name');
  perform pg_temp.fails($q$select public.request_account('<b>Name</b>', 'a@b.co', '01700000000')$q$, 'bad_name');
  perform pg_temp.fails($q$select public.request_account('Name', 'not-an-email', '01700000000')$q$, 'bad_email');
  perform pg_temp.fails($q$select public.request_account('Name', 'a@b.co', '12')$q$, 'bad_phone');
  perform pg_temp.fails($q$select public.request_account(null, null, null)$q$, 'bad_name');
  perform pg_temp.fails('select * from public.account_requests', 'permission denied');
  perform pg_temp.fails($q$insert into public.account_requests(name, email, phone) values ('Name', 'a@b.co', '01700000000')$q$, 'permission denied');
  perform pg_temp.fails('select public.account_request_decide(gen_random_uuid(), true)', 'permission denied');
  raise notice 'PASS: a visitor can not read, write or decide, and bad input is refused';
end $$;
reset role;

set role authenticated;
do $$ declare r text; begin
  foreach r in array array['staff', 'boss', 'sales', ''] loop
    perform set_config('t.role', r, false);
    if exists (select 1 from public.account_requests) then raise exception 'FAIL: "%" reads the requests', r; end if;
    perform pg_temp.fails('select public.account_request_decide(gen_random_uuid(), true)', 'admin_only');
  end loop;
  raise notice 'PASS: only the Admin sees and decides requests';
end $$;
select set_config('t.role', 'admin', false), set_config('t.uid', '00000000-0000-0000-0000-0000000000a1', false);
do $$ declare rid uuid; uid uuid; begin
  select id into strict rid from public.account_requests where status = 'pending';
  perform pg_temp.fails(format('select public.account_request_decide(%L, true, %L, %L)', (select id from public.account_requests where status = 'known' limit 1), 'long-enough-1', 'staff'), 'request_closed');
  perform pg_temp.fails(format('select public.account_request_decide(%L, true, %L, %L)', rid, 'short', 'staff'), 'weak_password');
  perform pg_temp.fails(format('select public.account_request_decide(%L, true, %L, %L)', rid, 'long-enough-1', 'owner'), 'bad_role');
  perform pg_temp.fails(format('select public.account_request_decide(%L, true, %L, null)', rid, 'long-enough-1'), 'bad_role');
  perform pg_temp.fails(format('update public.account_requests set status = %L', 'approved'), 'permission denied');
  if (select status from public.account_requests where id = rid) <> 'pending' then raise exception 'FAIL: a failed approval closed the request'; end if;
  uid := public.account_request_decide(rid, true, 'long-enough-1', 'staff', 'New P. Person');
  if (select (status, user_id, decided_by) from public.account_requests where id = rid) is distinct from ('approved'::text, uid, 'Synthetic Admin'::text) then raise exception 'FAIL: approved row'; end if;
  perform pg_temp.fails(format('select public.account_request_decide(%L, false)', rid), 'request_closed');
  raise notice 'PASS: approval creates the login once, a failed one leaves the request open';
end $$;
reset role;
do $$ begin
  if (select (name, role) from public.profiles where email = 'new.person@test.example') is distinct from ('New P. Person'::text, 'staff'::text) then raise exception 'FAIL: profile'; end if;
  if not exists (select 1 from public.audit_log where tbl = 'account_requests' and new->>'status' = 'approved') then raise exception 'FAIL: no audit row'; end if;
  if exists (select 1 from public.audit_log where new::text like '%long-enough%') then raise exception 'FAIL: password in the audit log'; end if;
end $$;

set role anon;
select public.request_account('Other Person', 'other@test.example', '01700000001');
set role authenticated;
select public.account_request_decide((select id from public.account_requests where status = 'pending'), false);
reset role;
do $$ begin
  if (select status from public.account_requests where email = 'other@test.example') <> 'rejected' or exists (select 1 from auth.users where email = 'other@test.example') then raise exception 'FAIL: reject'; end if;
  raise notice 'PASS: a rejected request creates no login';
  -- 4 used so far; a known email uses the limit too, so the limit can't tell known from new
  for i in 1..5 loop perform public.request_account('Person', format('p%s@test.example', i), '01700000000'); end loop;
  perform public.request_account('Person', 'admin@test.example', '01700000000');
  perform pg_temp.fails($q$select public.request_account('Person', 'p9@test.example', '01700000000')$q$, 'too_many_requests');
  perform pg_temp.fails($q$select public.request_account('Person', 'admin@test.example', '01700000000')$q$, 'too_many_requests');
  update public.account_requests set created_at = now() - interval '2 hours';
  insert into public.account_requests(name, email, phone, status, created_at) select 'Person', 'q@test.example', '01700000000', 'known', now() - interval '2 hours' from generate_series(1, 20);
  perform pg_temp.fails($q$select public.request_account('Person', 'p9@test.example', '01700000000')$q$, 'too_many_requests');
  update public.account_requests set created_at = now() - interval '2 days';
  perform public.request_account('Person', 'p9@test.example', '01700000000');
  raise notice 'PASS: 10 an hour and 30 a day, the same for a known and a new email';
end $$;
