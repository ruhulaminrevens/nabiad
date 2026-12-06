-- Isolated PostgreSQL tests for schema_app_brand.sql (synthetic data only).
create table if not exists public.profiles (id uuid primary key, email text, name text, role text, active boolean default true);
create table if not exists public.audit_log (id bigserial primary key, at timestamptz not null default now(), user_id uuid, user_name text, tbl text, action text, row_key text, old jsonb, new jsonb);
\i database/migrations/schema_app_brand.sql
\i database/migrations/schema_app_brand.sql
do $$
declare r public.app_brand; ok boolean;
begin
  select * into r from public.app_brand;
  if r.name <> 'NABIAD' or r.tagline <> 'Smart Finance Suite' or r.logo is not null then raise exception 'FAIL: default row %', r; end if;
  raise notice 'PASS: default brand row, safe to run twice';

  perform set_config('t.role', 'staff', true);
  begin perform public.app_brand_set('X', 'Y', null, false); ok := false; exception when others then ok := true; end;
  if not ok then raise exception 'FAIL: staff changed the brand'; end if;
  raise notice 'PASS: only the Admin can change the brand';

  insert into public.profiles(id, email, name, role) values ('00000000-0000-0000-0000-0000000000a1', 'a@example.test', 'Synthetic Admin', 'admin') on conflict do nothing;
  perform set_config('t.role', 'admin', true);
  perform set_config('t.uid', '00000000-0000-0000-0000-0000000000a1', true);
  r := public.app_brand_set('  Acme  ', 'Finance', 'data:image/png;base64,iVBORw0KGgo=', false);
  if r.name <> 'Acme' or r.tagline <> 'Finance' or r.logo is null or r.updated_by <> 'Synthetic Admin' then raise exception 'FAIL: set %', r; end if;
  if not exists (select 1 from public.audit_log where tbl = 'app_brand' and new->>'logo' = 'custom') then raise exception 'FAIL: no audit row'; end if;
  raise notice 'PASS: Admin sets name, tagline and logo; audit row written';

  r := public.app_brand_set('Acme', 'Finance', null, false);
  if r.logo is null then raise exception 'FAIL: null logo without clear removed the logo'; end if;
  r := public.app_brand_set('Acme', '', null, true);
  if r.logo is not null or r.tagline <> '' then raise exception 'FAIL: clear logo / empty tagline %', r; end if;
  raise notice 'PASS: logo kept unless cleared; empty tagline allowed';

  begin perform public.app_brand_set('Acme', 'x', 'data:image/svg+xml;base64,PHN2Zz4=', false); ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'FAIL: SVG logo accepted'; end if;
  begin insert into public.app_brand(id) values (2); ok := false; exception when check_violation then ok := true; end;
  if not ok then raise exception 'FAIL: second brand row accepted'; end if;
  raise notice 'PASS: SVG/HTML logos and a second row are refused';
end $$;
