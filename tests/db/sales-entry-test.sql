-- SQL checks for schema_sales_entry.sql (throw-away database only). Run by tests/db/run.sh after sales-phase2-test.sql
-- in the same database (profiles, groups, parties of sales-role-test.sql). Made-up data only.
\o /dev/null
-- bring the stand-in tables up to the real columns this file uses
alter table public.inv_orders add column if not exists date date, add column if not exists location text, add column if not exists asm text,
  add column if not exists transport text, add column if not exists vehicle text, add column if not exists rent numeric,
  add column if not exists lines jsonb not null default '{}'::jsonb, add column if not exists free text, add column if not exists remarks text,
  add column if not exists status text not null default 'pending', add column if not exists delivery_date date,
  add column if not exists total_qty numeric not null default 0, add column if not exists entered_by text,
  add column if not exists user_id uuid default auth.uid(), add column if not exists created_at timestamptz default now(),
  add column if not exists party_id uuid;
create table if not exists public.inv_locks (month date primary key);
alter table public.dist_parties add column if not exists district text;
alter table public.dist_collections add column if not exists asm text, add column if not exists remarks text, add column if not exists decided_by text,
  add column if not exists decision_note text, add column if not exists entered_by text, add column if not exists user_id uuid default auth.uid();
alter table public.accounts add column if not exists holder text, add column if not exists bank text, add column if not exists status text default 'Active',
  add column if not exists sort int default 0, add column if not exists acno text;
update public.accounts set holder = 'Nabiad Dist', bank = 'Test Bank', acno = '1234567890';
insert into public.accounts(code, status) values ('OLD-1', 'Closed');
update public.inv_items set rate_dist = 1000 where name = 'Coil';
update public.inv_items set rate_dist = 500 where name = 'Old';
-- the totals trigger the real table has (inv_order_calc, simplified) and the staff write policies of production
create or replace function public.t_calc() returns trigger language plpgsql as $$
declare k text; v jsonb; tq numeric := 0; tv numeric := 0;
begin for k, v in select * from jsonb_each(new.lines) loop tq := tq + (v->>'q')::numeric; tv := tv + (v->>'q')::numeric * (v->>'r')::numeric; end loop;
  new.total_qty := tq; new.value := tv; return new; end $$;
create trigger inv_order_calc before insert or update on public.inv_orders for each row execute function public.t_calc();
create policy w_i on public.inv_orders for insert to authenticated with check (public.my_role() in ('admin','staff'));
create policy w_u on public.inv_orders for update to authenticated using (public.my_role() in ('admin','staff')) with check (public.my_role() in ('admin','staff'));
create policy w_d on public.inv_orders for delete to authenticated using (public.my_role() = 'admin');
create policy w_i on public.dist_collections for insert to authenticated with check (public.my_role() = 'admin' or (public.my_role() = 'staff' and status = 'pending'));
create policy w_u on public.dist_collections for update to authenticated using (public.my_role() in ('admin','staff')) with check (public.my_role() in ('admin','staff'));
grant insert, update, delete on public.inv_orders, public.dist_collections to authenticated;
grant usage on sequence public.inv_orders_id_seq to authenticated;

\i database/migrations/schema_sales_entry.sql
\i database/migrations/schema_sales_entry.sql

create function pg_temp.as_user(u text, r text) returns void language sql as $$
  select set_config('t.uid', u, false), set_config('t.role', r, false), set_config('t.jwt', '{}', false) $$;
create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create function pg_temp.err(sql text) returns text language plpgsql as $$
begin execute sql; return 'none'; exception when others then return sqlerrm; end $$;
create function pg_temp.gate(path text) returns boolean language plpgsql as $$
begin perform set_config('request.path', path, true); perform public.api_request_guard(); return true;
exception when insufficient_privilege then return false; end $$;

set role authenticated;
-- RSM login (Party R, Party K in scope): order with a forged rate, other channel, status and date
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
insert into public.inv_orders(ch, date, party, party_id, lines, status, transport, entered_by, user_id)
  select 'nir', '2026-01-01', 'Fake', '00000000-0000-0000-0000-0000000000b1', jsonb_build_object(id::text, jsonb_build_object('q', 3, 'r', 1)), 'ok', 'Truck', 'Someone', '00000000-0000-0000-0000-00000000000a'
  from public.inv_items where name = 'Coil';
select pg_temp.ok((select count(*) = 1 from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b1' and ch = 'dist' and status = 'pending'
  and date = (now() at time zone 'Asia/Dhaka')::date and party = 'Party R' and value = 3000 and entered_by = 'RSM user (Sales)' and user_id = '00000000-0000-0000-0000-0000000000c1'),
  'sales order: channel dist, Pending, today, party name from the master, rate 1,000 from Items (not 1), own name and id');
select pg_temp.ok(pg_temp.err($$insert into public.inv_orders(ch, party_id, lines) values ('dist', '00000000-0000-0000-0000-0000000000b4', '{"1":{"q":1,"r":1}}')$$) like '%sales_party_not_allowed%',
  'order for a party outside the groups refused');
select pg_temp.ok(pg_temp.err(format($$insert into public.inv_orders(ch, party_id, lines) values ('dist', '00000000-0000-0000-0000-0000000000b1', '{"%s":{"q":1,"r":1}}')$$,
  (select id from public.inv_items where name = 'Niramoy only'))) like '%sales_item_not_allowed%', 'non-Distribution item refused');
select pg_temp.ok(pg_temp.err(format($$insert into public.inv_orders(ch, party_id, lines) values ('dist', '00000000-0000-0000-0000-0000000000b1', '{"%s":{"q":1,"r":1}}')$$,
  (select id from public.inv_items where name = 'Old'))) like '%sales_item_not_allowed%', 'inactive item refused');
select pg_temp.ok(pg_temp.err($$insert into public.inv_orders(ch, party_id, lines) values ('dist', '00000000-0000-0000-0000-0000000000b1', '{}')$$) like '%sales_order_empty%', 'empty order refused');
-- change and delete own Pending order
update public.inv_orders set lines = jsonb_build_object((select id::text from public.inv_items where name = 'Coil'), jsonb_build_object('q', 5, 'r', 9)), status = 'ok', date = '2025-01-01'
  where party_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select value = 5000 and status = 'pending' and date = (now() at time zone 'Asia/Dhaka')::date from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b1'),
  'own Pending order edited: qty changed, rate, status and date kept');
-- office moves it to Today: locked for the login
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
update public.inv_orders set status = 'today' where party_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
update public.inv_orders set remarks = 'x' where party_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select remarks is null and status = 'today' from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b1'), 'after the office acts the login cannot change it (no row matched)');
delete from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select count(*) = 1 from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b1' and status = 'today'), 'and cannot delete it');
-- a second Pending order is deletable by its owner, not by another sales login
insert into public.inv_orders(ch, party_id, lines) select 'dist', '00000000-0000-0000-0000-0000000000b2', jsonb_build_object(id::text, jsonb_build_object('q', 1)) from public.inv_items where name = 'Coil';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales');
delete from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
select pg_temp.ok((select count(*) = 1 from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b2'), 'another sales login cannot delete it');
delete from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b2';
select pg_temp.ok((select count(*) = 0 from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b2'), 'owner deletes own Pending order');
-- month lock
reset role; insert into public.inv_locks values (date_trunc('month', (now() at time zone 'Asia/Dhaka'))::date); set role authenticated;
select pg_temp.ok(pg_temp.err($$insert into public.inv_orders(ch, party_id, lines) values ('dist', '00000000-0000-0000-0000-0000000000b1', '{"1":{"q":1}}')$$) like '%month_locked%', 'locked month refused for sales');
reset role; delete from public.inv_locks; set role authenticated;

-- staff keep their order rights; staff edits are not forced by the sales rules
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
update public.inv_orders set status = 'ok', remarks = 'delivered' where party_id = '00000000-0000-0000-0000-0000000000b1';
insert into public.inv_orders(ch, date, party, lines, status) values ('nir', current_date, 'Niramoy Traders', '{"1":{"q":2,"r":7}}', 'ok');
select pg_temp.ok((select count(*) = 1 from public.inv_orders where ch = 'nir' and value = 14) and (select status = 'ok' from public.inv_orders where party_id = '00000000-0000-0000-0000-0000000000b1'),
  'staff still edit status and save any channel at their own rate');

-- collections
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
select pg_temp.ok((select jsonb_array_length(a) = 2 and a::text not like '%1234567890%' and a::text like '%DBBL-17%' and a::text like '%Cash%' and a::text not like '%OLD-1%'
  from (select public.sales_deposit_accounts() a) x), 'deposit accounts: active codes and Cash, no account numbers, no closed account');
insert into public.dist_collections(id, date, party_id, party, account, amount, status, decided_by, remarks)
  values ('00000000-0000-0000-0000-0000000000d1', (now() at time zone 'Asia/Dhaka')::date, '00000000-0000-0000-0000-0000000000b2', 'Fake', 'DBBL-17', 2500, 'approved', 'Me', ' slip 123 ');
select pg_temp.ok((select status = 'pending' and party = 'Party K' and decided_by is null and remarks = 'slip 123' and user_id = '00000000-0000-0000-0000-0000000000c1' and entered_by = 'RSM user (Sales)'
  from public.dist_collections where id = '00000000-0000-0000-0000-0000000000d1'), 'sales collection: Pending, party from master, cannot pre-approve, own name');
select pg_temp.ok(pg_temp.err($$insert into public.dist_collections(id, date, party_id, account, amount) values (gen_random_uuid(), (now() at time zone 'Asia/Dhaka')::date, '00000000-0000-0000-0000-0000000000b4', 'Cash', 10)$$) like '%sales_party_not_allowed%', 'collection for another group refused');
select pg_temp.ok(pg_temp.err($$insert into public.dist_collections(id, date, party_id, account, amount) values (gen_random_uuid(), (now() at time zone 'Asia/Dhaka')::date + 1, '00000000-0000-0000-0000-0000000000b1', 'Cash', 10)$$) like '%sales_collection_date%', 'future date refused');
select pg_temp.ok(pg_temp.err($$insert into public.dist_collections(id, date, party_id, account, amount) values (gen_random_uuid(), (now() at time zone 'Asia/Dhaka')::date - 30, '00000000-0000-0000-0000-0000000000b1', 'Cash', 10)$$) like '%sales_collection_date%', 'more than 7 days back refused');
select pg_temp.ok(pg_temp.err($$insert into public.dist_collections(id, date, party_id, account, amount) values (gen_random_uuid(), (now() at time zone 'Asia/Dhaka')::date, '00000000-0000-0000-0000-0000000000b1', 'OLD-1', 10)$$) like '%sales_collection_account%', 'closed account refused');
select pg_temp.ok(pg_temp.err($$insert into public.dist_collections(id, date, party_id, account, amount) values (gen_random_uuid(), (now() at time zone 'Asia/Dhaka')::date, '00000000-0000-0000-0000-0000000000b1', 'Cash', 0)$$) like '%bad_amount%', 'zero amount refused');
-- slip on own Pending collection
insert into public.dist_collection_slips(collection_id, img, note) values ('00000000-0000-0000-0000-0000000000d1', 'data:image/jpeg;base64,AAAA', 'deposited at branch');
select pg_temp.ok((select count(*) = 1 from public.dist_collection_slips), 'slip saved for own Pending collection');
select pg_temp.ok(pg_temp.err($$insert into public.dist_collection_slips(collection_id, img) values ('00000000-0000-0000-0000-0000000000d1', 'javascript:alert(1)')$$) <> 'none', 'non-image slip refused');
-- staff approve: locked for the login, slip readable by staff
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
select pg_temp.ok((select count(*) = 1 from public.dist_collection_slips where note = 'deposited at branch'), 'staff read the slip');
update public.dist_collections set status = 'approved' where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
update public.dist_collections set amount = 1 where id = '00000000-0000-0000-0000-0000000000d1';
delete from public.dist_collections where id = '00000000-0000-0000-0000-0000000000d1';
select pg_temp.ok((select amount = 2500 from public.dist_collections where id = '00000000-0000-0000-0000-0000000000d1'), 'approved collection: login cannot change or delete it');
update public.dist_collection_slips set note = 'changed';
select pg_temp.ok((select note = 'deposited at branch' from public.dist_collection_slips), 'and cannot change its slip');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales');
select pg_temp.ok((select count(*) = 0 from public.dist_collection_slips), 'another sales login does not see the slip');

-- gate
select pg_temp.ok(pg_temp.gate('/dist_collection_slips') and pg_temp.gate('/rpc/sales_deposit_accounts') and pg_temp.gate('/inv_orders'), 'gate: slips, deposit accounts and orders open for sales');
select pg_temp.ok(not pg_temp.gate('/accounts') and not pg_temp.gate('/inv_locks'), 'gate: accounts table and locks still closed');
reset role;
select pg_temp.as_user('', '');
