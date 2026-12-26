-- Checks for schema_tally_live_sync.sql on a throw-away database (made-up data only). Runs after the group BI / P&L / ROI checks.
\set ON_ERROR_STOP 1
\o /dev/null
-- minimal copies of the app tables a rename touches (columns as in production)
create table if not exists public.bank_tally_map (code text primary key, ledger text not null, company text not null default 'Nabiad-Cash & Bank', updated_by text, updated_at timestamptz default now());
create table if not exists public.cashbook_ledgers (id bigserial primary key, name text, kind text, cat_r text, cat_p text, bank_code text, active boolean default true,
  created_by text, updated_at timestamptz default now(), created_at timestamptz default now(), in_tally boolean not null default false, origin text not null default 'admin',
  ic_hint text, ic_company text, ic_ledger text, ic_by text, ic_at timestamptz);
create unique index if not exists cashbook_ledgers_name_u on public.cashbook_ledgers (lower(name));
create table if not exists public.cash_tally_vouchers (date date, type text, ref text, ledger text, amount numeric, report_ledger text, cashbook_edit jsonb, primary key (date, type, ref));
create table if not exists public.distribution_party_ledger_map (party_id uuid primary key, ledger text not null);
create table if not exists public.sales_group_access (user_id uuid, company text, grp text, created_by text, created_at timestamptz default now(), primary key (user_id, company, grp));

insert into public.tally_groups (company, name, parent) values ('Nabiad-Cash & Bank', 'Banks', null), ('Nabiad-Cash & Bank', 'Old Area', 'Banks'), ('Nabiad-Cash & Bank', 'Sub Area', 'Old Area');
insert into public.tally_ledgers (company, name, parent, opening) values ('Nabiad-Cash & Bank', 'Old Bank', 'Banks', -500), ('Nabiad-Cash & Bank', 'Cash', 'Cash-in-hand', 0),
  ('Nabiad-Cash & Bank', 'Shop', 'Old Area', 0), ('Nabiad-Cash & Bank', 'Ghost unused', 'Banks', -70), ('Nabiad-Cash & Bank', 'Ghost used', 'Banks', -90);
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries, cancelled, deleted) values
  ('Nabiad-Cash & Bank', 'r1', '2026-11-02', 'Receipt', 100, '[{"ledger":"Old Bank","amount":-100},{"ledger":"Shop","amount":100}]', false, false),
  ('Nabiad-Cash & Bank', 'r2', '2024-02-02', 'Payment', 40, '[{"ledger":"Shop","amount":-40},{"ledger":"Old Bank","amount":40}]', false, false),
  ('Nabiad-Cash & Bank', 'r3', '2025-02-02', 'Payment', 5, '[{"ledger":"Ghost used","amount":-5},{"ledger":"Cash","amount":5}]', false, false),
  ('Depo', 'other', '2026-11-02', 'Receipt', 1, '[{"ledger":"Old Bank","amount":-1},{"ledger":"Cash","amount":1}]', false, false);
insert into public.bank_tally_map (code, ledger) values ('B1', 'Old Bank');
insert into public.cashbook_ledgers (name, kind, cat_r, bank_code, in_tally) values ('Old Bank', 'both', 'cat', 'B1', true);
insert into public.cash_tally_vouchers values ('2026-11-02', 'receipt', '(No. :1)', 'Old Bank', 100, null, null);
insert into public.sales_group_access (user_id, company, grp) values ('00000000-0000-0000-0000-000000000001', 'Nabiad-Cash & Bank', 'Old Area');
insert into public.tally_roi_rules (company, kind, name, role) values ('Nabiad-Cash & Bank', 'ledger', 'Old Bank', 'interest');
select public.tally_bi_refresh(true);

-- only the Bridge login
set t.role = 'admin'; set role authenticated;
do $$ begin perform public.tally_rename_master('Nabiad-Cash & Bank', 'ledger', 'Old Bank', 'New Bank'); raise exception 'FAIL: admin could rename';
  exception when insufficient_privilege then raise notice 'PASS: only the Bridge renames'; end $$;
do $$ begin perform public.tally_prune_masters('Nabiad-Cash & Bank', 'ledger', array['Cash']); raise exception 'FAIL: admin could prune';
  exception when insufficient_privilege then raise notice 'PASS: only the Bridge prunes'; end $$;
do $$ begin perform public.tally_live_touch('Depo', array[date '2026-11-01']); raise exception 'FAIL: admin could touch';
  exception when insufficient_privilege then raise notice 'PASS: only the Bridge touches the summary'; end $$;
reset role; set role anon;
do $$ begin perform public.tally_rename_master('a', 'ledger', 'b', 'c'); raise exception 'FAIL: anon could call';
  exception when insufficient_privilege then raise notice 'PASS: anon cannot call'; end $$;
reset role;

-- rename in slices of a year (vouchers from 2024-02-02 to 2026-11-02)
create table tt.before as select sum(dr) dr, sum(cr) cr, sum(n) n from public.tally_ledger_month where company = 'Nabiad-Cash & Bank';
set t.role = 'bridge'; set role authenticated;
select tt.expect(public.tally_rename_master('Nabiad-Cash & Bank', 'ledger', 'Old Bank', 'New Bank', 365) = '{"changed":1,"more":true}', 'first slice: one voucher, more to do');
select tt.expect(public.tally_rename_master('Nabiad-Cash & Bank', 'ledger', 'Old Bank', 'New Bank', 365) = '{"changed":0,"more":true}', 'a slice without this ledger goes on');
select tt.expect(public.tally_rename_master('Nabiad-Cash & Bank', 'ledger', 'Old Bank', 'New Bank', 365) = '{"changed":1,"more":false}', 'last slice finishes');
select tt.expect(public.tally_rename_master('Nabiad-Cash & Bank', 'ledger', 'Old Bank', 'New Bank') = '{"changed":0,"more":false}', 'a repeated rename does nothing');
reset role;
select tt.expect(not exists (select 1 from public.tally_vouchers where company = 'Nabiad-Cash & Bank' and entries::text like '%Old Bank%'), 'no voucher keeps the old name');
select tt.expect((select entries from public.tally_vouchers where company = 'Nabiad-Cash & Bank' and guid = 'r2') = '[{"ledger":"Shop","amount":-40},{"ledger":"New Bank","amount":40}]', 'amounts and line order unchanged');
select tt.expect((select entries::text from public.tally_vouchers where company = 'Depo' and guid = 'other') like '%Old Bank%', 'the same name in another company is not touched');
select tt.expect((select count(*) from public.tally_ledgers where company = 'Nabiad-Cash & Bank' and name in ('Old Bank', 'New Bank')) = 1
             and (select opening from public.tally_ledgers where company = 'Nabiad-Cash & Bank' and name = 'New Bank') = -500, 'one ledger row, opening once');
select tt.expect((select row(sum(dr), sum(cr), sum(n)) from public.tally_ledger_month where company = 'Nabiad-Cash & Bank') = (select row(dr, cr, n) from tt.before), 'monthly totals unchanged');
select tt.expect((select ledger from public.bank_tally_map where code = 'B1') = 'New Bank', 'bank map follows');
select tt.expect((select count(*) from public.cashbook_ledgers where name in ('Old Bank', 'New Bank') and cat_r = 'cat' and bank_code = 'B1') = 2, 'Cash Book: new name has the same settings, old name stays for saved days');
select tt.expect((select ledger from public.cash_tally_vouchers) = 'New Bank', 'Cash Book Tally lines follow');
select tt.expect((select count(*) from public.tally_roi_rules where company = 'Nabiad-Cash & Bank' and name = 'New Bank') = 1, 'ROI rule follows');
select tt.expect((select vouchers = 2 and done from public.tally_rename_log where new_name = 'New Bank'), 'rename logged');

-- group rename
set t.role = 'bridge'; set role authenticated;
select public.tally_rename_master('Nabiad-Cash & Bank', 'group', 'Old Area', 'New Area');
reset role;
select tt.expect((select parent from public.tally_ledgers where company = 'Nabiad-Cash & Bank' and name = 'Shop') = 'New Area'
             and (select parent from public.tally_groups where company = 'Nabiad-Cash & Bank' and name = 'Sub Area') = 'New Area'
             and not exists (select 1 from public.tally_groups where company = 'Nabiad-Cash & Bank' and name = 'Old Area'), 'group rename moves ledgers and sub-groups');
select tt.expect((select grp from public.sales_group_access) = 'New Area', 'Sales access follows the group');

-- chain in the order the Bridge uses (B -> C, then A -> B), then a swap through a temporary name
insert into public.tally_ledgers (company, name, parent, opening) values ('Nabiad-Cash & Bank', 'Chain A', 'Banks', 1), ('Nabiad-Cash & Bank', 'Chain B', 'Banks', 2);
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values
  ('Nabiad-Cash & Bank', 'c1', '2026-11-03', 'Receipt', 1, '[{"ledger":"Chain A","amount":-1},{"ledger":"Cash","amount":1}]'),
  ('Nabiad-Cash & Bank', 'c2', '2026-11-03', 'Receipt', 2, '[{"ledger":"Chain B","amount":-2},{"ledger":"Cash","amount":2}]');
insert into public.bank_tally_map (code, ledger) values ('CA', 'Chain A'), ('CB', 'Chain B');
insert into public.cashbook_ledgers (name, kind, bank_code) values ('Chain A', 'both', 'CA'), ('Chain B', 'both', 'CB');
create function tt.rename_all(o text, n text) returns void language plpgsql as $$ begin
  while (public.tally_rename_master('Nabiad-Cash & Bank', 'ledger', o, n, 366)->>'more')::boolean loop end loop; end $$;
grant usage on schema tt to authenticated; grant execute on function tt.rename_all(text, text) to authenticated;
set t.role = 'bridge'; set role authenticated;
select tt.rename_all('Chain B', 'Chain C'); select tt.rename_all('Chain A', 'Chain B');
reset role;
select tt.expect((select string_agg(code || '=' || ledger, ',' order by code) from public.bank_tally_map where code in ('CA', 'CB')) = 'CA=Chain B,CB=Chain C', 'chain: each bank follows its own ledger');
select tt.expect((select string_agg(guid || '=' || (entries->0->>'ledger'), ',' order by guid) from public.tally_vouchers where company = 'Nabiad-Cash & Bank' and guid in ('c1', 'c2')) = 'c1=Chain B,c2=Chain C', 'chain: vouchers stay apart');
select tt.expect((select string_agg(name || '=' || bank_code, ',' order by name) from public.cashbook_ledgers where name in ('Chain B', 'Chain C')) = 'Chain B=CA,Chain C=CB', 'chain: Cash Book settings follow');
set t.role = 'bridge'; set role authenticated;
select tt.rename_all('Chain B', 'Chain B (renaming 1)'); select tt.rename_all('Chain C', 'Chain B'); select tt.rename_all('Chain B (renaming 1)', 'Chain C');
reset role;
select tt.expect((select string_agg(code || '=' || ledger, ',' order by code) from public.bank_tally_map where code in ('CA', 'CB')) = 'CA=Chain C,CB=Chain B'
             and (select string_agg(name || '=' || bank_code, ',' order by name) from public.cashbook_ledgers where name in ('Chain B', 'Chain C')) = 'Chain B=CB,Chain C=CA'
             and (select string_agg(name || '=' || opening, ',' order by name) from public.tally_ledgers where name like 'Chain%') = 'Chain B=2,Chain C=1'
             and not exists (select 1 from public.cashbook_ledgers where name like '%(renaming%'), 'swap: everything follows and no temporary name stays');
delete from public.tally_ledgers where name like 'Chain%'; delete from public.tally_vouchers where company = 'Nabiad-Cash & Bank' and guid in ('c1', 'c2'); select public.tally_bi_refresh(true);

-- prune
set t.role = 'bridge'; set role authenticated;
select tt.expect(public.tally_prune_masters('Nabiad-Cash & Bank', 'ledger', array['Cash', 'Shop', 'New Bank']) = '{"removed":1,"kept":1}', 'unused old name removed, used one kept');
reset role;
select tt.expect((select opening from public.tally_ledgers where company = 'Nabiad-Cash & Bank' and name = 'Ghost used') = 0, 'a kept old name has no opening');
insert into public.tally_ledgers (company, name) select 'Big', 'L' || g from generate_series(1, 40) g;
set t.role = 'bridge'; set role authenticated;
select tt.expect((public.tally_prune_masters('Big', 'ledger', array['L1'])->>'refused')::boolean, 'a partial list never empties the ledgers');
reset role; insert into public.tally_ledgers (company, name) select 'Small', 'L' || g from generate_series(1, 12) g; set t.role = 'bridge'; set role authenticated;
select tt.expect((public.tally_prune_masters('Small', 'ledger', array['L1', 'L2'])->>'refused')::boolean, 'a small company is not emptied either');
do $$ begin perform public.tally_prune_masters('Big', 'ledger', '{}'); raise exception 'FAIL: empty list accepted';
  exception when invalid_parameter_value then raise notice 'PASS: empty list refused'; end $$;

-- live touch: one month of one company equals a full rebuild
reset role;
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values ('Depo', 'live1', '2026-11-21', 'Sales', 25, '[{"ledger":"Party A","amount":-25},{"ledger":"Sales","amount":25}]');
set t.role = 'bridge'; set role authenticated;
select tt.expect(public.tally_live_touch('Depo', array[date '2026-11-21']), 'touch runs');
reset role;
create table tt.live as select * from public.tally_ledger_month;
select tt.expect((select last_synced_at > now() - interval '1 minute' and last_vdate = '2026-11-21' from public.tally_bi_company where company = 'Depo'), 'company line refreshed');
update public.tally_sync_runs set finished_at = now() - interval '1 day' where finished_at > now() - interval '1 day';
update public.tally_refresh_state set computed_at = now() - interval '1 hour' where job = 'group_bi';
select public.tally_bi_refresh();
select tt.expect((select computed_at from public.tally_refresh_state where job = 'group_bi') < now() - interval '50 minutes', 'live touches hold back the full rebuild');
insert into public.tally_sync_runs (company, kind, started_at, finished_at, ok) values ('Depo', 'daybook', now(), now(), true);
select public.tally_bi_refresh();
select tt.expect((select computed_at from public.tally_refresh_state where job = 'group_bi') > now() - interval '1 minute', 'a finished sync still gets its full rebuild');
select tt.expect(not exists ((select * from tt.live except select * from public.tally_ledger_month) union all (select * from public.tally_ledger_month except select * from tt.live)), 'live months equal the full rebuild');
