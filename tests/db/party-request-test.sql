-- SQL checks for schema_party_requests.sql (throw-away database only). Run by tests/db/run.sh after sales-entry-test.sql
-- in the same database (profiles and sales logins of sales-role-test.sql). Made-up data only.
\o /dev/null
alter table public.dist_parties add column if not exists address text, add column if not exists contact_person text,
  add column if not exists phone text, add column if not exists note text, add column if not exists active boolean default true,
  add column if not exists entered_by text;
create or replace function public.audit_trg() returns trigger language plpgsql security definer set search_path = public as $$
begin insert into public.audit_log(user_name, tbl, action, row_key, old, new)
  values ('t', tg_table_name, lower(tg_op), coalesce(to_jsonb(new), to_jsonb(old))->>'id', case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null; end $$;   -- stand-in for the real audit_trg (schema_v6.sql)
create table if not exists public.tally_bridge_users (user_id uuid primary key);
create or replace function public.is_tally_bridge() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.tally_bridge_users where user_id = auth.uid()) $$;
insert into public.profiles(id, email, name, role) values ('00000000-0000-0000-0000-0000000000e1', 'bridge@test', 'Bridge', 'staff');
insert into public.tally_bridge_users values ('00000000-0000-0000-0000-0000000000e1');
insert into public.tally_groups values ('Nabiad Distribution Ltd.', 'Sundry Debtors', 'Primary'), ('Nabiad Distribution Ltd.', 'North SM', 'Sundry Debtors'),
  ('Nabiad Distribution Ltd.', 'Bogra ASM', 'North SM'), ('Nabiad Distribution Ltd.', 'Dhaka SM', 'Sundry Debtors');
insert into public.tally_ledgers values ('Nabiad Distribution Ltd.', 'Old Store-Bogra', 'Bogra ASM');
insert into public.sales_group_access(user_id, company, grp) values ('00000000-0000-0000-0000-0000000000c2', 'Nabiad Distribution Ltd.', 'North SM');

\i database/migrations/schema_party_requests.sql
\i database/migrations/schema_party_requests.sql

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
-- ASM login (given North SM): group list = North SM and its sub-group only
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales');
select pg_temp.ok((select string_agg(grp, ',' order by grp) from public.party_request_groups()) = 'Bogra ASM,North SM', 'sales group list: own group and its sub-groups only');
select pg_temp.ok(pg_temp.err($$select * from public.party_request_groups('00000000-0000-0000-0000-0000000000c1')$$) like '%not_allowed%', 'sales cannot list another login''s groups');
select pg_temp.ok(pg_temp.gate('party_requests') and pg_temp.gate('rpc/party_request_groups') and not pg_temp.gate('rpc/party_request_decide') and not pg_temp.gate('party_ledger_settings'),
  'API gate: request table and group list allowed for sales, decide / settings refused');
insert into public.party_requests(name, grp, phone, status, party_id, tally_status, user_id)
  values ('  New   Store-Bogra ', 'Bogra ASM', '017-11 abc', 'approved', '00000000-0000-0000-0000-0000000000b1', 'created', '00000000-0000-0000-0000-00000000000a');
select pg_temp.ok((select count(*) = 1 from public.party_requests where name = 'New Store-Bogra' and status = 'pending' and party_id is null and tally_status is null
  and user_id = '00000000-0000-0000-0000-0000000000c2' and requested_by = 'ASM user (Sales)' and asm = 'Bogra ASM' and phone = '017-11 '),
  'sales request: name tidied, Pending, no party / Tally state, own id and name, ASM defaults to the group, phone cleaned');
select pg_temp.ok(pg_temp.err($$insert into public.party_requests(name, grp) values ('Other-Dhaka', 'Dhaka SM')$$) like '%party_group_not_allowed%', 'group outside the login''s groups refused');
select pg_temp.ok(pg_temp.err($$insert into public.party_requests(name, grp) values ('old store-bogra', 'Bogra ASM')$$) like '%party_exists%', 'name already a Tally ledger refused');
select pg_temp.ok(pg_temp.err($$insert into public.party_requests(name, grp) values ('Party K', 'Bogra ASM')$$) like '%party_exists%', 'name already an app party refused');
select pg_temp.ok(pg_temp.err($$insert into public.party_requests(name, grp) values ('new store-bogra', 'North SM')$$) like '%duplicate%', 'a second open request with the same name refused');
select pg_temp.ok(pg_temp.err($$insert into public.party_requests(name, grp) values ('Bad <Store>', 'North SM')$$) like '%party_name_bad%', 'name with < > & " refused');
update public.party_requests set note = 'near bus stand', status = 'approved' where name = 'New Store-Bogra';
select pg_temp.ok((select note = 'near bus stand' and status = 'pending' from public.party_requests where name = 'New Store-Bogra'), 'own Pending request editable, status cannot be set');
select pg_temp.ok(pg_temp.err($$select public.party_request_decide((select id from public.party_requests where name = 'New Store-Bogra'), 'approve')$$) like '%not_allowed%', 'sales cannot approve');
-- another sales login sees nothing of it
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
select pg_temp.ok((select count(*) = 0 from public.party_requests), 'another sales login cannot read the request');
update public.party_requests set note = 'x';
select pg_temp.ok((select count(*) = 0 from public.party_requests where note = 'x'), 'another sales login cannot change it');

-- Staff edits and approves; Bridge queue stays empty while the switch is off
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
update public.party_requests set district = 'Bogra', address = 'Satmatha' where name = 'New Store-Bogra';
insert into public.party_requests(name, grp) values ('Staff Store-Dhaka', 'Dhaka SM');
select pg_temp.ok((select count(*) = 2 from public.party_requests) and (select district = 'Bogra' from public.party_requests where name = 'New Store-Bogra'), 'staff reads all, edits any field, may file under any group');
select pg_temp.ok(pg_temp.err($$select public.party_request_decide((select id from public.party_requests where name = 'Staff Store-Dhaka'), 'reject', '')$$) like '%reason_required%', 'reject needs a reason');
select public.party_request_decide((select id from public.party_requests where name = 'Staff Store-Dhaka'), 'reject', 'Duplicate shop');
select public.party_request_decide((select id from public.party_requests where name = 'New Store-Bogra'), 'approve', 'ok');
select pg_temp.ok((select q.status = 'approved' and q.tally_status = 'queued' and q.decided_by = 'Staff' and p.name = 'New Store-Bogra' and p.district = 'Bogra' and p.asm = 'Bogra ASM'
  from public.party_requests q join public.dist_parties p on p.id = q.party_id where q.name = 'New Store-Bogra'), 'approve: app party created with the request''s fields, queued for Tally');
select pg_temp.ok((select status = 'rejected' and decision_note = 'Duplicate shop' from public.party_requests where name = 'Staff Store-Dhaka'), 'reject: reason kept');
select pg_temp.ok(pg_temp.err($$update public.party_requests set note = 'late' where name = 'New Store-Bogra'$$) like '%party_request_locked%', 'approved request is locked for edits');
select pg_temp.ok(pg_temp.err($$delete from public.party_requests where name = 'New Store-Bogra'$$) like '%party_request_locked%', 'approved request cannot be deleted');
select pg_temp.ok(pg_temp.err($$select public.admin_set_party_ledger_create(true)$$) like '%not_allowed%', 'staff cannot switch Tally creation on');

select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1', 'staff');
select pg_temp.ok((select count(*) = 0 from public.list_party_ledger_work()) and not public.reserve_party_ledger((select id from public.party_requests where name = 'New Store-Bogra')),
  'switch off: the Bridge gets no work and cannot reserve');

-- Admin switches on (audit-logged); Bridge reserves, reports
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
select public.admin_set_party_ledger_create(true);
reset role;
select pg_temp.ok((select create_enabled from public.party_ledger_settings) and exists (select 1 from public.audit_log where tbl = 'party_ledger_settings'), 'Admin switches Tally creation on, audit-logged');
set role authenticated;
select pg_temp.ok((select count(*) = 0 from public.list_party_ledger_work()), 'a non-Bridge login gets no work');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1', 'staff');
select pg_temp.ok((select count(*) = 1 and min(name) = 'New Store-Bogra' and min(grp) = 'Bogra ASM' from public.list_party_ledger_work()), 'Bridge lists the approved request');
select pg_temp.ok(public.reserve_party_ledger((select id from public.party_requests where name = 'New Store-Bogra')), 'Bridge reserves the request');
select pg_temp.ok(not public.reserve_party_ledger((select id from public.party_requests where name = 'New Store-Bogra')), 'reserve once only');
select pg_temp.ok(pg_temp.err($$select public.report_party_ledger_result((select id from public.party_requests where name = 'New Store-Bogra'), 'done')$$) like '%bad_status%', 'unknown result refused');
select pg_temp.ok(public.report_party_ledger_result((select id from public.party_requests where name = 'New Store-Bogra'), 'failed', 'Group not found'), 'failure reported');
select pg_temp.ok((select tally_status = 'failed' and tally_error = 'Group not found' and tally_attempts = 1 from public.party_requests where name = 'New Store-Bogra'), 'failure and reason kept');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
select pg_temp.ok(pg_temp.err($$select public.party_request_retry((select id from public.party_requests where name = 'New Store-Bogra'))$$) like '%not_allowed%', 'only the Admin sends a failed request again');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
select public.party_request_retry((select id from public.party_requests where name = 'New Store-Bogra'));
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e1', 'staff');
select pg_temp.ok(public.reserve_party_ledger((select id from public.party_requests where name = 'New Store-Bogra')), 'retry: reserved again');
select pg_temp.ok(public.report_party_ledger_result((select id from public.party_requests where name = 'New Store-Bogra'), 'created'), 'created reported');
select pg_temp.ok((select tally_status = 'created' and tally_error is null and tally_attempts = 2 from public.party_requests where name = 'New Store-Bogra'), 'created state kept');
select pg_temp.ok(not public.report_party_ledger_result((select id from public.party_requests where name = 'New Store-Bogra'), 'failed'), 'a finished request cannot be reported again');

-- approving a name Tally already has links it instead of creating it
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
reset role;
insert into public.party_requests(name, grp, user_id) values ('Tally Only-Bogra', 'Bogra ASM', null);
insert into public.tally_ledgers values ('Nabiad Distribution Ltd.', 'Tally Only-Bogra', 'Bogra ASM');
set role authenticated;
select public.party_request_decide((select id from public.party_requests where name = 'Tally Only-Bogra'), 'approve');
select pg_temp.ok((select tally_status = 'exists' and party_id is not null from public.party_requests where name = 'Tally Only-Bogra'), 'name already in Tally: linked (exists), not queued');
reset role;
select pg_temp.ok(exists (select 1 from public.audit_log where tbl = 'party_requests' and action = 'update'), 'request changes are audit-logged');
\o
