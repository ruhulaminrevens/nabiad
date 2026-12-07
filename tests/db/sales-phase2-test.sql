-- SQL checks for schema_sales_ledger_login.sql (throw-away database only). Run by tests/db/run.sh right after
-- sales-role-test.sql in the same database (its profiles, groups and ledgers are reused). Made-up data only.
\o /dev/null
-- stand-ins for Supabase Auth and the Tally mirror tables this file reads
create or replace function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('t.jwt', true), ''), '{}')::jsonb $$;
create table auth.users (id uuid primary key, email text, phone text, phone_confirmed_at timestamptz, phone_change text default '', phone_change_token text default '');
create table auth.mfa_factors (id uuid primary key default gen_random_uuid(), user_id uuid, status text);
insert into auth.users(id, email) select id, email from public.profiles;
alter table public.tally_ledgers add column if not exists opening numeric;
create table public.tally_vouchers (company text, guid text, vdate date, vtype text, vno text, narration text, entries jsonb,
  cancelled boolean default false, deleted boolean default false);
create table public.tally_ledger_month (company text, ledger text, m date, dr numeric, cr numeric, n int);
create table public.tally_bi_company (company text primary key, first_vdate date, last_vdate date, last_synced_at timestamptz);
create table public.tally_refresh_state (job text primary key, computed_at timestamptz);
create function public.tally_bi_non_accounting(t text) returns boolean language sql immutable as $$ select t ilike '%order%' $$;
update public.tally_ledgers set opening = -1000 where company = 'Co D' and name = 'Party R';
insert into public.tally_ledgers(company, name, parent, opening) values ('Co D', 'Cash', 'Cash-in-hand', 0);
insert into public.tally_vouchers(company, guid, vdate, vtype, vno, entries) values
  ('Co D', 'v1', '2026-11-20', 'Sales', '1', '[{"ledger":"Party R","amount":-300},{"ledger":"Sales","amount":300}]'),
  ('Co D', 'v2', '2026-12-02', 'Receipt', '2', '[{"ledger":"Cash","amount":-100},{"ledger":"Party R","amount":100}]'),
  ('Co D', 'v3', '2026-12-03', 'Sales', '3', '[{"ledger":"Party O","amount":-50},{"ledger":"Sales","amount":50}]'),
  ('Co D', 'v4', '2026-12-04', 'Sales Order', '4', '[{"ledger":"Party R","amount":-999},{"ledger":"Sales","amount":999}]');
insert into public.tally_ledger_month values ('Co D', 'Party R', '2026-11-01', 300, 0, 1), ('Co D', 'Sales', '2026-11-01', 0, 300, 1);   -- what the monthly refresh builds

\i database/migrations/schema_sales_ledger_login.sql
\i database/migrations/schema_sales_ledger_login.sql

create function pg_temp.as_user(u text, r text, jwt text default '{}') returns void language sql as $$
  select set_config('t.uid', u, false), set_config('t.role', r, false), set_config('t.jwt', jwt, false) $$;
create function pg_temp.gate(path text) returns boolean language plpgsql as $$
begin perform set_config('request.path', path, true); perform public.api_request_guard(); return true;
exception when insufficient_privilege then return false; end $$;
create function pg_temp.ok(c boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(c, false) then raise exception 'FAIL: %', msg; end if; raise notice 'PASS: %', msg; end $$;
create function pg_temp.denied(sql text) returns boolean language plpgsql as $$
begin execute sql; return false; exception when insufficient_privilege then return true; end $$;
create table pg_temp.j (k text, v jsonb);
grant all on pg_temp.j to authenticated;

set role authenticated;
-- RSM login (group Dhaka Parties: Party R, party k): ledger list and balances only for its ledgers
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
insert into pg_temp.j values ('cos', public.sales_ledger_balances(null, null, null, null)),
  ('bal', public.sales_ledger_balances('Co D', '2026-12-01', '2026-12-06', null)),
  ('book', public.sales_ledger_book('Co D', 'Party R', '2026-12-01', '2026-12-06', null));
select pg_temp.ok((select jsonb_array_length(v->'companies') = 1 and v->'companies'->0->>'company' = 'Co D' and (v->'companies'->0->>'ledgers')::int = 2 from pg_temp.j where k = 'cos'),
  'sales company list: only Co D, 2 ledgers in scope');
select pg_temp.ok((select jsonb_array_length(v->'rows') = 2 and not exists (select 1 from jsonb_array_elements(v->'rows') r where r->>'ledger' in ('Party O', 'Cash', 'Sales')) from pg_temp.j where k = 'bal'),
  'sales balances list only the 2 ledgers under its groups (no Party O, Cash, Sales)');
select pg_temp.ok((select (r->>'opening')::numeric = -1300 and (r->>'cr')::numeric = 100 and (r->>'closing')::numeric = -1200 from pg_temp.j, jsonb_array_elements(v->'rows') r where k = 'bal' and r->>'ledger' = 'Party R'),
  'Party R opening 1,300 Dr (master 1,000 + Nov sale 300), Dec receipt 100, closing 1,200 Dr; Sales Order left out');
select pg_temp.ok((select (v->>'opening')::numeric = -1300 and (v->>'n')::int = 1 and (v->>'closing')::numeric = -1200 from pg_temp.j where k = 'book'),
  'Party R book: same opening and closing, 1 line');
select pg_temp.ok(pg_temp.denied($$select public.sales_ledger_book('Co D', 'Party O', null, null, null)$$), 'sales cannot open a ledger outside its groups');
select pg_temp.ok(pg_temp.denied($$select public.sales_ledger_book('Co D', 'Cash', null, null, null)$$), 'sales cannot open the Cash ledger');
select pg_temp.ok(pg_temp.denied($$select public.sales_ledger_balances('Co X', null, null, null)$$), 'sales cannot list another company');
select pg_temp.ok(pg_temp.denied($$select public.sales_ledger_balances('Co D', null, null, '00000000-0000-0000-0000-0000000000c2')$$), 'sales cannot use another login''s scope');

-- the Admin reads a sales login's ledger ("view as user"); staff and boss cannot use these functions
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
select pg_temp.ok((select jsonb_array_length(public.sales_ledger_balances('Co D', '2026-12-01', '2026-12-06', '00000000-0000-0000-0000-0000000000c2')->'rows') = 1),
  'Admin view-as: the ASM login (Mirpur) has 1 ledger');
select pg_temp.ok(pg_temp.denied($$select public.sales_ledger_balances(null, null, null, null)$$), 'Admin without a target user: refused (not a sales login)');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
select pg_temp.ok(pg_temp.denied($$select public.sales_ledger_balances(null, null, null, '00000000-0000-0000-0000-0000000000c1')$$), 'staff cannot read a sales login''s ledger');

-- login options: all off by default; nothing changes for a sales login
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales');
select pg_temp.ok((select not (s->'policy'->>'sales_email')::boolean and not (s->'policy'->>'sales_phone')::boolean and not (s->'policy'->>'sales_2fa')::boolean
  and not (s->>'email_verified')::boolean from (select public.my_login_status() s) x), 'policy off by default; status readable by the sales login');
select pg_temp.ok(pg_temp.gate('/dist_parties') and pg_temp.gate('/rpc/sales_ledger_balances') and pg_temp.gate('/rpc/sales_ledger_book'), 'gate: sales reaches parties and the ledger RPCs');
select pg_temp.ok(not pg_temp.gate('/rpc/tally_ledger_balances') and not pg_temp.gate('/cheques'), 'gate: still refuses the Admin ledger RPC and cheques');
select pg_temp.ok(pg_temp.denied($$select public.admin_set_login_policy(false, false, false)$$), 'sales cannot change the policy');
select pg_temp.ok(pg_temp.denied($$update public.app_login_policy set sales_2fa = false$$), 'sales cannot write the policy table');
select pg_temp.ok(pg_temp.denied($$insert into public.login_verifications(user_id, email, email_verified_at) values ('00000000-0000-0000-0000-0000000000c1', 'rsm@test', now())$$),
  'sales cannot mark itself verified by writing the table');
select pg_temp.ok(pg_temp.denied($$select public.mark_email_verified()$$), 'mark_email_verified refuses a password session');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales', format('{"amr":[{"method":"otp","timestamp":%s}]}', extract(epoch from now() - interval '2 hours')::bigint));
select pg_temp.ok(pg_temp.denied($$select public.mark_email_verified()$$), 'mark_email_verified refuses an email code older than 30 minutes');

-- the Admin turns all three on (audit-logged)
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
select public.admin_set_login_policy(true, true, true);
select pg_temp.ok((select sales_email and sales_phone and sales_2fa and updated_by = 'Admin' from public.app_login_policy), 'Admin turned email, phone and 2FA on');
reset role;
select pg_temp.ok((select count(*) = 1 from public.audit_log where new->>'event' = 'login_policy_changed'), 'policy change audit-logged');
set role authenticated;
select pg_temp.ok((select jsonb_array_length(public.admin_login_status()) = 3), 'Admin sees the 3 sales logins'' verification state');
select pg_temp.ok(pg_temp.gate('/cheques'), 'Admin is not affected by the sales options');
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c', 'staff');
select pg_temp.ok(pg_temp.gate('/cheques') and pg_temp.denied($$select public.admin_login_status()$$), 'staff not affected; cannot read others'' verification state');

-- sales, password session at aal1, nothing verified: only the sign-in paths
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales', '{"aal":"aal1","email":"rsm@test"}');
select pg_temp.ok(pg_temp.gate('/profiles') and pg_temp.gate('/rpc/my_login_status') and pg_temp.gate('/rpc/mark_email_verified') and pg_temp.gate('/app_brand'), 'unverified: sign-in paths still open');
select pg_temp.ok(not pg_temp.gate('/dist_parties') and not pg_temp.gate('/rpc/sales_ledger_balances'), 'unverified: parties and ledger closed');
-- 2FA done (aal2) but email and phone not yet
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales', '{"aal":"aal2"}');
select pg_temp.ok(not pg_temp.gate('/dist_parties'), 'aal2 alone is not enough while email and phone are required');
-- email code sign-in a minute ago: mark_email_verified works
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales', format('{"aal":"aal2","amr":[{"method":"otp","timestamp":%s}]}', extract(epoch from now() - interval '1 minute')::bigint));
select public.mark_email_verified();
select pg_temp.ok((select (s->>'email_verified')::boolean from (select public.my_login_status() s) x), 'email verified after a fresh email code');
select pg_temp.ok(not pg_temp.gate('/dist_parties'), 'still closed until the phone is verified');
reset role;
update auth.users set phone = '8801700000000', phone_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000c1';
set role authenticated;
select pg_temp.ok(pg_temp.gate('/dist_parties') and pg_temp.gate('/rpc/sales_ledger_book'), 'email + phone + aal2: everything in scope is open');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c1', 'sales', '{"aal":"aal1"}');
select pg_temp.ok(not pg_temp.gate('/dist_parties'), 'a new password-only session (aal1) is closed again while 2FA is required');
-- another sales login is not helped by the first one's verification
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales', '{"aal":"aal2"}');
select pg_temp.ok(not pg_temp.gate('/dist_parties'), 'verification is per login');

-- the Admin resets the phone; options off again opens everything
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a', 'admin');
select public.admin_reset_login_verification('00000000-0000-0000-0000-0000000000c1', 'phone');
reset role;
select pg_temp.ok((select phone is null and phone_confirmed_at is null from auth.users where id = '00000000-0000-0000-0000-0000000000c1'), 'Admin reset the phone verification');
set role authenticated;
select public.admin_set_login_policy(false, false, false);
select pg_temp.as_user('00000000-0000-0000-0000-0000000000c2', 'sales', '{"aal":"aal1"}');
select pg_temp.ok(pg_temp.gate('/dist_parties'), 'options off: a sales login works as before');
reset role;
select pg_temp.as_user('', '');
