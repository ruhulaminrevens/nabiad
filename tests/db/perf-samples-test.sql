-- Checks for schema_perf_samples.sql on a throw-away database (no project data).
\set ON_ERROR_STOP 1
\o /dev/null
create schema if not exists tt;
create or replace function tt.expect(ok boolean, msg text) returns void language plpgsql as $$
begin if not ok then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
grant usage on schema tt to authenticated; grant execute on function tt.expect(boolean, text) to authenticated;

-- a signed-in staff user inserts own samples; user_id comes from auth.uid()
set t.uid = '00000000-0000-0000-0000-0000000000a1'; set t.role = 'staff';
set role authenticated;
insert into public.perf_samples (app_version, kind, route, ms, first_visit, requests, device, net) values
  ('6.213', 'start', 'dash', 1840, true, 7, 'desktop-8gb', '4g'), ('6.213', 'page', 'cash', 320, true, 2, 'desktop-8gb', '4g'), ('6.213', 'page', 'cash', 90, false, 0, 'desktop-8gb', '4g');
reset role;
select tt.expect((select count(*) from public.perf_samples where user_id = '00000000-0000-0000-0000-0000000000a1') = 3, 'staff can add own samples; user_id is the signed-in user');

set role authenticated;
do $$ begin insert into public.perf_samples (app_version, kind, route, ms) values ('6.213', 'page', 'dash', 1);
  update public.perf_samples set ms = 1; raise exception 'FAIL: staff could update'; exception when insufficient_privilege then raise notice 'PASS: staff cannot update samples'; end $$;
do $$ begin delete from public.perf_samples; raise exception 'FAIL: staff could delete'; exception when insufficient_privilege then raise notice 'PASS: staff cannot delete samples'; end $$;
do $$ begin execute 'insert into public.perf_samples (user_id, app_version, kind, route, ms) values (''00000000-0000-0000-0000-0000000000b2'', ''6.213'', ''page'', ''dash'', 5)';
  raise exception 'FAIL: staff could set another user_id'; exception when insufficient_privilege then raise notice 'PASS: staff cannot set user_id'; end $$;
select tt.expect((select count(*) from public.perf_samples) = 0, 'staff cannot read samples');
do $$ begin perform public.perf_summary(7); raise exception 'FAIL: staff could read the summary'; exception when insufficient_privilege then raise notice 'PASS: staff cannot read the summary'; end $$;
do $$ begin insert into public.perf_samples (app_version, kind, route, ms) values ('6.213', 'page', 'Dash; drop', 5); raise exception 'FAIL: bad route accepted';
  exception when check_violation then raise notice 'PASS: route must be a plain page key'; end $$;
do $$ begin insert into public.perf_samples (app_version, kind, route, ms) values ('6.213', 'page', 'dash', 999999); raise exception 'FAIL: huge ms accepted';
  exception when check_violation then raise notice 'PASS: ms must be at most 120 s'; end $$;

-- no role (inactive / signed out) cannot insert
set t.role = '';
do $$ begin insert into public.perf_samples (app_version, kind, route, ms) values ('6.213', 'page', 'dash', 5); raise exception 'FAIL: user without role could insert';
  exception when insufficient_privilege then raise notice 'PASS: user without an active role cannot insert'; end $$;
reset role;

-- anon has no access
set role anon;
do $$ begin insert into public.perf_samples (app_version, kind, route, ms) values ('6.213', 'page', 'dash', 5); raise exception 'FAIL: anon could insert';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot insert'; end $$;
reset role;

-- admin reads rows and the summary
set t.uid = '00000000-0000-0000-0000-0000000000c3'; set t.role = 'admin';
set role authenticated;
select tt.expect((select count(*) from public.perf_samples) = 3, 'admin reads all samples');
select tt.expect((select samples from public.perf_summary(7) where route = 'cash' and not first_visit) = 1
  and (select p50_ms from public.perf_summary(7) where route = 'dash' and kind = 'start') = 1840, 'admin summary groups by page and first visit');
reset role;
