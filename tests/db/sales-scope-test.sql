-- SQL checks for schema_sales_scope.sql (throw-away database only). Run by tests/db/run.sh.
create table public.profiles (id uuid primary key, email text, name text, role text);
create table public.dist_asms (id uuid primary key default gen_random_uuid(), name text not null, active boolean default true);
create table if not exists public.dist_parties (id uuid primary key, name text);
alter table public.dist_parties add column if not exists asm text;
\i database/migrations/schema_sales_scope.sql
\i database/migrations/schema_sales_scope.sql

insert into public.dist_asms(id, name, level) values
  ('00000000-0000-0000-0000-0000000000a1', 'Rahim RSM', 'RSM'),
  ('00000000-0000-0000-0000-0000000000a2', 'Karim ASM', 'ASM'),
  ('00000000-0000-0000-0000-0000000000a3', 'Selim SM', 'SM'),
  ('00000000-0000-0000-0000-0000000000a4', 'Other ASM', 'ASM');
update public.dist_asms set manager_id = '00000000-0000-0000-0000-0000000000a1' where id = '00000000-0000-0000-0000-0000000000a2';
update public.dist_asms set manager_id = '00000000-0000-0000-0000-0000000000a2' where id = '00000000-0000-0000-0000-0000000000a3';
insert into public.dist_parties(id, name, asm) values
  ('00000000-0000-0000-0000-0000000000b1', 'Party R', 'Rahim RSM'),
  ('00000000-0000-0000-0000-0000000000b2', 'Party K', ' karim asm '),
  ('00000000-0000-0000-0000-0000000000b3', 'Party S', 'Selim SM'),
  ('00000000-0000-0000-0000-0000000000b4', 'Party O', 'Other ASM'),
  ('00000000-0000-0000-0000-0000000000b5', 'Party none', null);
insert into public.profiles values
  ('00000000-0000-0000-0000-00000000000a', 'admin@test', 'Admin', 'admin', null),
  ('00000000-0000-0000-0000-0000000000c1', 'rsm@test', 'RSM user', 'staff', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000c2', 'asm@test', 'ASM user', 'staff', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000c3', 'sm@test', 'SM user', 'staff', '00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000c4', 'plain@test', 'Plain', 'staff', null);

do $$
declare n int; j jsonb;
begin
  select count(*) into n from public.sales_party_ids('00000000-0000-0000-0000-0000000000c1'); if n <> 3 then raise exception 'RSM should see 3 parties, got %', n; end if;
  select count(*) into n from public.sales_party_ids('00000000-0000-0000-0000-0000000000c2'); if n <> 2 then raise exception 'ASM should see 2 parties, got %', n; end if;
  select count(*) into n from public.sales_party_ids('00000000-0000-0000-0000-0000000000c3'); if n <> 1 then raise exception 'SM should see 1 party, got %', n; end if;
  select count(*) into n from public.sales_party_ids('00000000-0000-0000-0000-0000000000c4'); if n <> 0 then raise exception 'unlinked user should see 0 parties, got %', n; end if;
  if exists (select 1 from public.sales_party_ids('00000000-0000-0000-0000-0000000000c1') x where x = '00000000-0000-0000-0000-0000000000b4') then raise exception 'RSM sees another team'; end if;
  raise notice 'PASS: party scope follows the team (RSM 3, ASM 2, SM 1, unlinked 0)';

  begin update public.dist_asms set manager_id = '00000000-0000-0000-0000-0000000000a3' where id = '00000000-0000-0000-0000-0000000000a1'; raise exception 'loop allowed'; exception when check_violation then null; end;
  begin update public.dist_asms set manager_id = id where id = '00000000-0000-0000-0000-0000000000a4'; raise exception 'self manager allowed'; exception when check_violation then null; end;
  begin update public.dist_asms set level = 'BOSS' where id = '00000000-0000-0000-0000-0000000000a4'; raise exception 'bad level allowed'; exception when check_violation then null; end;
  raise notice 'PASS: manager loops, self-manager and unknown levels are refused';

  perform set_config('t.uid', '00000000-0000-0000-0000-00000000000a', true); perform set_config('t.role', 'admin', true);
  j := public.admin_view_as_scope('00000000-0000-0000-0000-0000000000c2');
  if not (j->>'scoped')::boolean or jsonb_array_length(j->'party_ids') <> 2 or j->'person'->>'level' <> 'ASM' or jsonb_array_length(j->'team') <> 2 then raise exception 'bad scope %', j; end if;
  j := public.admin_view_as_scope('00000000-0000-0000-0000-0000000000c4');
  if (j->>'scoped')::boolean then raise exception 'unlinked user is scoped %', j; end if;
  perform set_config('t.role', 'staff', true);
  begin perform public.admin_view_as_scope('00000000-0000-0000-0000-0000000000c2'); raise exception 'staff allowed'; exception when insufficient_privilege then null; end;
  raise notice 'PASS: admin_view_as_scope is Admin-only and returns the team scope';
end $$;
