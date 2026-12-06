-- SQL checks for schema_sales_role.sql (throw-away database only). Run by tests/db/run.sh after supabase-stub.sql.
-- Builds small stand-ins for the real tables with their real read policies, applies migrations 36 and the sales role
-- file, then signs in as admin / staff / boss / sales and checks what each can read and call.
\o /dev/null
create table public.profiles (id uuid primary key, email text, name text, role text check (role in ('admin','staff','boss')),
  active boolean not null default true);
create table public.dist_asms (id uuid primary key default gen_random_uuid(), name text not null, active boolean default true);
alter table public.dist_parties add column if not exists asm text;
create table public.cheques (id serial primary key, amount numeric);
create table public.accounts (code text primary key);
create table public.app_secrets (k text primary key, v text);
create table public.inv_items (id serial primary key, name text, in_dist boolean, active boolean default true, rate_dist numeric);
create table public.inv_orders (id serial primary key, ch text, party text, value numeric);
create table public.dist_opening (id serial primary key, party_id uuid, opening numeric);
create table public.dist_sales_reg (id serial primary key, party_id uuid, amount numeric);
create table public.app_brand (id int primary key, name text);
create table public.perf_samples (id serial primary key, user_id uuid default auth.uid(), ms int);
create table public.no_rls_table (id int);   -- RLS off: only the API gate protects it
create schema storage;
create table storage.objects (id serial primary key, bucket_id text, name text);
create table public.audit_log (id serial primary key, user_name text, tbl text, action text, row_key text, old jsonb, new jsonb);
create table public.tally_groups (company text, name text, parent text, primary key (company, name));
create table public.tally_ledgers (company text, name text, parent text, primary key (company, name));

\i database/migrations/schema_sales_scope.sql

-- the real read policies these tables have in production ("any signed-in role")
do $$ declare t text; begin
  foreach t in array array['profiles','dist_asms','dist_parties','dist_collections','cheques','accounts','app_secrets','inv_items',
    'inv_orders','dist_opening','dist_sales_reg','app_brand','perf_samples'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy r on public.%I for select to authenticated using (public.my_role() is not null)', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;
create policy w on public.cheques for insert to authenticated with check (public.my_role() in ('admin','staff'));
create policy w on public.perf_samples for insert to authenticated with check (user_id = auth.uid());
grant insert on public.cheques, public.perf_samples to authenticated;
grant usage on sequence public.cheques_id_seq, public.perf_samples_id_seq to authenticated;
grant select on public.no_rls_table to authenticated;
alter table storage.objects enable row level security;
create policy r on storage.objects for select to authenticated using (public.my_role() is not null);
grant usage on schema storage to authenticated; grant select on storage.objects to authenticated;

\i database/migrations/schema_sales_role.sql
\i database/migrations/schema_sales_role.sql

insert into public.dist_asms(id, name, level) values
  ('00000000-0000-0000-0000-0000000000a1', 'Rahim RSM', 'RSM'),
  ('00000000-0000-0000-0000-0000000000a2', 'Karim ASM', 'ASM'),
  ('00000000-0000-0000-0000-0000000000a4', 'Other ASM', 'ASM');
update public.dist_asms set manager_id = '00000000-0000-0000-0000-0000000000a1' where id = '00000000-0000-0000-0000-0000000000a2';
insert into public.dist_parties(id, name, asm) values
  ('00000000-0000-0000-0000-0000000000b1', 'Party R', 'Rahim RSM'),
  ('00000000-0000-0000-0000-0000000000b2', 'Party K', 'Karim ASM'),
  ('00000000-0000-0000-0000-0000000000b4', 'Party O', 'Other ASM');
insert into public.dist_collections(id, date, party_id, party, amount, status) values
  (gen_random_uuid(), current_date, '00000000-0000-0000-0000-0000000000b1', 'Party R', 100, 'approved'),
  (gen_random_uuid(), current_date, '00000000-0000-0000-0000-0000000000b2', 'Party K', 200, 'pending'),
  (gen_random_uuid(), current_date, '00000000-0000-0000-0000-0000000000b4', 'Party O', 400, 'approved');
insert into public.inv_orders(ch, party, value) values ('dist', ' party k ', 10), ('dist', 'Party O', 20), ('nir', 'Party K', 30);
insert into public.inv_items(name, in_dist, active) values ('Coil', true, true), ('Niramoy only', false, true), ('Old', true, false);
insert into public.dist_opening(party_id, opening) values ('00000000-0000-0000-0000-0000000000b2', 5), ('00000000-0000-0000-0000-0000000000b4', 6);
insert into public.dist_sales_reg(party_id, amount) values ('00000000-0000-0000-0000-0000000000b1', 7), ('00000000-0000-0000-0000-0000000000b4', 8);
insert into public.cheques(amount) values (1), (2);
insert into public.accounts values ('DBBL-17');
insert into public.app_secrets values ('history_key', 'x');
insert into public.app_brand values (1, 'NABIAD');
insert into storage.objects(bucket_id, name) values ('cheque-photos', '2026/a.jpg');
insert into public.profiles(id, email, name, role) values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test', 'Admin', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'boss@test', 'Boss', 'boss'),
  ('00000000-0000-0000-0000-00000000000c', 'staff@test', 'Staff', 'staff');
insert into public.profiles(id, email, name, role, sales_person_id) values
  ('00000000-0000-0000-0000-0000000000c1', 'rsm@test', 'RSM user', 'sales', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c2', 'asm@test', 'ASM user', 'sales', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000c9', 'unlinked@test', 'Unlinked', 'sales', null);
insert into public.tally_groups values ('Co D', 'Sundry Debtors', 'Primary'), ('Co D', 'Dhaka Parties', 'Sundry Debtors'),
  ('Co D', 'Mirpur', 'Dhaka Parties'), ('Co D', 'Gazipur Parties', 'Sundry Debtors'), ('Co X', 'Dhaka Parties', 'Sundry Debtors');
insert into public.tally_ledgers values ('Co D', 'Party R', 'Dhaka Parties'), ('Co D', 'party k ', 'Mirpur'), ('Co D', 'Party O', 'Gazipur Parties'),
  ('Co X', 'Party O', 'Dhaka Parties');   -- same group name in another company must not leak Party O
-- the Admin assigns groups (through the function, as the app does)
select set_config('t.uid', '00000000-0000-0000-0000-00000000000a', false), set_config('t.role', 'admin', false);
select public.admin_set_sales_groups('00000000-0000-0000-0000-0000000000c1', 'Co D', array['Dhaka Parties', ' Dhaka Parties']);
select public.admin_set_sales_groups('00000000-0000-0000-0000-0000000000c2', 'Co D', array['Mirpur']);
do $$ begin
  if (select count(*) from public.sales_group_access) <> 2 then raise exception 'FAIL: group assignment rows'; end if;
  if (select count(*) from public.audit_log where new->>'event' = 'sales_groups_changed') <> 2 then raise exception 'FAIL: group change not audit-logged'; end if;
  begin perform public.admin_set_sales_groups('00000000-0000-0000-0000-00000000000c', 'Co D', array['Mirpur']); raise exception 'FAIL: groups given to a staff login'; exception when raise_exception then if sqlerrm <> 'not_sales_user' then raise; end if; end;
  raise notice 'PASS: Admin assigns Tally groups to sales logins only (duplicates folded, audit-logged)';
end $$;
select set_config('t.uid', '', false), set_config('t.role', '', false);

create function pg_temp.as_user(u text, r text) returns void language sql as $$
  select set_config('t.uid', u, false), set_config('t.role', r, false) $$;
create function pg_temp.n(sql text) returns int language plpgsql as $$ declare k int; begin execute 'select count(*) from ' || sql into k; return k; end $$;
create function pg_temp.expect(label text, got int, want int) returns void language plpgsql as $$
begin if got is distinct from want then raise exception 'FAIL %: got %, want %', label, got, want; end if; end $$;
create function pg_temp.gate(path text) returns boolean language plpgsql as $$
begin perform set_config('request.path', path, true); perform public.api_request_guard(); return true;
exception when insufficient_privilege then return false; end $$;

-- every RLS table in public got the guard
do $$ declare missing text; begin
  select string_agg(c.relname, ', ') into missing from pg_class c join pg_namespace s on s.oid = c.relnamespace
  where s.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
    and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'sales_guard' and p.permissive = 'RESTRICTIVE');
  if missing is not null then raise exception 'FAIL: no restrictive sales_guard on %', missing; end if;
  raise notice 'PASS: restrictive sales_guard on every RLS table (and storage.objects)';
end $$;

set role authenticated;

-- admin, boss and staff read exactly what they read before
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
select pg_temp.expect('admin cheques', pg_temp.n('public.cheques'), 2), pg_temp.expect('admin parties', pg_temp.n('public.dist_parties'), 3),
       pg_temp.expect('admin collections', pg_temp.n('public.dist_collections'), 3), pg_temp.expect('admin profiles', pg_temp.n('public.profiles'), 6), pg_temp.expect('admin groups', pg_temp.n('public.sales_group_access'), 2),
       pg_temp.expect('admin photos', pg_temp.n('storage.objects'), 1), pg_temp.expect('admin items', pg_temp.n('public.inv_items'), 3);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b', 'boss');
select pg_temp.expect('boss cheques', pg_temp.n('public.cheques'), 2), pg_temp.expect('boss secrets', pg_temp.n('public.app_secrets'), 1),
       pg_temp.expect('boss orders', pg_temp.n('public.inv_orders'), 3);
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
select pg_temp.expect('staff cheques', pg_temp.n('public.cheques'), 2), pg_temp.expect('staff accounts', pg_temp.n('public.accounts'), 1);
insert into public.cheques(amount) values (3);
select pg_temp.expect('admin/boss/staff gate', (pg_temp.gate('/cheques') and pg_temp.gate('/rpc/tally_overview'))::int, 1);
do $$ begin raise notice 'PASS: admin, boss and staff keep their access; staff can still insert; the API gate lets them through'; end $$;

-- RSM login with group 'Dhaka Parties': its ledgers and the sub-group Mirpur's; nothing else
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
select pg_temp.expect('rsm cheques', pg_temp.n('public.cheques'), 0), pg_temp.expect('rsm accounts', pg_temp.n('public.accounts'), 0),
       pg_temp.expect('rsm secrets', pg_temp.n('public.app_secrets'), 0), pg_temp.expect('rsm photos', pg_temp.n('storage.objects'), 0),
       pg_temp.expect('rsm parties', pg_temp.n('public.dist_parties'), 2), pg_temp.expect('rsm collections', pg_temp.n('public.dist_collections'), 2),
       pg_temp.expect('rsm own sales person', pg_temp.n('public.dist_asms'), 1), pg_temp.expect('rsm own profile only', pg_temp.n('public.profiles'), 1),
       pg_temp.expect('rsm dist orders of own parties', pg_temp.n('public.inv_orders'), 1), pg_temp.expect('rsm dist items', pg_temp.n('public.inv_items'), 1),
       pg_temp.expect('rsm opening', pg_temp.n('public.dist_opening'), 1), pg_temp.expect('rsm sales register', pg_temp.n('public.dist_sales_reg'), 1),
       pg_temp.expect('rsm brand', pg_temp.n('public.app_brand'), 1), pg_temp.expect('rsm own groups', pg_temp.n('public.sales_group_access'), 1),
       pg_temp.expect('rsm scope rpc', jsonb_array_length(public.sales_party_scope('00000000-0000-0000-0000-0000000000c1')->'party_ids'), 2);
do $$ begin
  begin perform public.sales_party_scope('00000000-0000-0000-0000-0000000000c2'); raise exception 'FAIL: sales read another login''s scope'; exception when insufficient_privilege then null; end;
  begin perform public.admin_set_sales_groups('00000000-0000-0000-0000-0000000000c1', 'Co D', array['Sundry Debtors']); raise exception 'FAIL: sales changed own groups'; exception when insufficient_privilege then null; end;
  begin insert into public.sales_group_access(user_id, company, grp) values ('00000000-0000-0000-0000-0000000000c1', 'Co D', 'Sundry Debtors'); raise exception 'FAIL: sales inserted a group'; exception when insufficient_privilege then null; end;
end $$;
do $$ begin
  if exists (select 1 from public.dist_parties where name = 'Party O') then raise exception 'FAIL: RSM sees another team'; end if;
  begin insert into public.cheques(amount) values (9); raise exception 'FAIL: sales inserted a cheque'; exception when insufficient_privilege then null; end;
  begin insert into public.perf_samples(ms) values (5); exception when others then raise exception 'FAIL: sales cannot record a speed sample: %', sqlerrm; end;
  raise notice 'PASS: group Dhaka Parties (with sub-group Mirpur) gives 2 parties and their collections, orders, opening, sales register; no cheques, accounts, secrets, photos; read-only; cannot change groups';
end $$;

-- ASM login with sub-group 'Mirpur' only
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales');
select pg_temp.expect('asm parties', pg_temp.n('public.dist_parties'), 1), pg_temp.expect('asm collections', pg_temp.n('public.dist_collections'), 1),
       pg_temp.expect('asm own sales person', pg_temp.n('public.dist_asms'), 1), pg_temp.expect('asm orders', pg_temp.n('public.inv_orders'), 1),
       pg_temp.expect('asm opening', pg_temp.n('public.dist_opening'), 1), pg_temp.expect('asm sales register', pg_temp.n('public.dist_sales_reg'), 0);

-- sales login without groups: nothing except own profile, items and brand
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c9', 'sales');
select pg_temp.expect('unlinked parties', pg_temp.n('public.dist_parties'), 0), pg_temp.expect('unlinked collections', pg_temp.n('public.dist_collections'), 0),
       pg_temp.expect('unlinked sales person', pg_temp.n('public.dist_asms'), 0), pg_temp.expect('unlinked profile', pg_temp.n('public.profiles'), 1);
do $$ begin raise notice 'PASS: a sub-group (Mirpur) login sees only its party; a login without groups sees no party; same group name in another company does not leak'; end $$;

-- API gate for sales
select pg_temp.expect('gate allows own tables', (pg_temp.gate('/dist_parties') and pg_temp.gate('dist_collections') and pg_temp.gate('/rpc/my_role'))::int, 1);
select pg_temp.expect('gate refuses cheques', pg_temp.gate('/cheques')::int, 0), pg_temp.expect('gate refuses no-RLS table', pg_temp.gate('/no_rls_table')::int, 0),
       pg_temp.expect('gate refuses definer RPC', pg_temp.gate('/rpc/reserve_distribution_collection_send')::int, 0),
       pg_temp.expect('gate refuses scope RPC', pg_temp.gate('/rpc/sales_party_ids')::int, 0), pg_temp.expect('gate refuses root', pg_temp.gate('/')::int, 0);
do $$ begin raise notice 'PASS: API gate lets a sales login reach only its tables and refuses cheques, unprotected tables and other functions'; end $$;

-- signed-out (anon) requests pass the gate untouched
reset role;
select pg_temp.as_user('', '');
select pg_temp.expect('anon gate', pg_temp.gate('/app_brand')::int, 1);

-- the role check now accepts 'sales'; admin_create_user knows it
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_role_check' and pg_get_constraintdef(oid) like '%sales%') then raise exception 'FAIL: role check'; end if;
  if position('''sales''' in pg_get_functiondef('public.admin_create_user(text,text,text,text)'::regprocedure)) = 0 then raise exception 'FAIL: admin_create_user'; end if;
  begin update public.profiles set role = 'manager' where email = 'rsm@test'; raise exception 'FAIL: unknown role accepted'; exception when check_violation then null; end;
  raise notice 'PASS: role check and admin_create_user accept sales and nothing else new';
end $$;
