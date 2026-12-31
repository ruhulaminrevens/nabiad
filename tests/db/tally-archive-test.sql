-- schema_tally_archive.sql on a throw-away database (made-up data only).
\set ON_ERROR_STOP 1
\o /dev/null
create schema ta;
create function ta.expect(ok boolean, what text) returns void language plpgsql as $$ begin if ok is not true then raise exception 'FAIL: %', what; end if; raise notice 'ok: %', what; end $$;
create function ta.fails(q text, pat text, what text) returns void language plpgsql as $$ begin
  begin execute q; exception when others then
    if sqlerrm ~* pat then raise notice 'ok: %', what; return; end if; raise exception 'FAIL: % (other error: %)', what, sqlerrm; end;
  raise exception 'FAIL: % (no error)', what; end $$;
-- what the Bridge reads from Tally: 600 vouchers in 2021-2022, of every form seen in the live mirror
create table ta.src as
select 'Co A'::text company, case when i % 97 = 0 then 'odd-guid-' || i else '0a1b2c3d-4e5f-6071-8293-a4b5c6d7e8f9-' || lpad(to_hex(i), 8, '0') end guid,
  date '2021-01-01' + i vdate, (array['Receipt','Payment','Journal','Sales Order'])[1 + i % 4] vtype, case when i % 11 = 0 then null else (i % 50)::text end vno,
  case i % 3 when 0 then null when 1 then 'narr % _ ' || i else 'টাকা জমা ' || i end narration,
  case when i % 20 = 0 then 0 when i % 20 = 1 then 1000.25 when i % 20 = 3 then 7 else i + 0.5 end::numeric(16,2) amount,
  case when i % 20 = 0 then '[]'::jsonb
       when i % 20 = 1 then '[{"ledger":"Cash","amount":-1000.25},{"ledger":"Party X","amount":600},{"ledger":"Cash","amount":400.25}]'::jsonb
       when i % 20 = 2 then jsonb_build_array(jsonb_build_object('ledger','Bank','amount',i + 0.5), jsonb_build_object('ledger','Party X','amount',-(i + 0.5)))
       when i % 20 = 3 then '[{"ledger":"Cash","amount":-7},{"ledger":"Party X","amount":5}]'::jsonb           -- does not balance
       when i % 20 = 4 then '[{"ledger":"Cash","amount":-1.125},{"ledger":"Party X","amount":1.125}]'::jsonb   -- three decimals
       else jsonb_build_array(jsonb_build_object('ledger','Cash','amount',-(i + 0.5)), jsonb_build_object('ledger','Party X','amount',i + 0.5)) end entries,
  case when i % 7 = 0 then 'Co B' end counter_company, i::bigint alter_id, i % 13 = 0 cancelled
from generate_series(1, 600) i;
create function ta.rows(f date, t date) returns jsonb language sql as $$ select coalesce(jsonb_agg(to_jsonb(s)), '[]') from ta.src s where vdate between f and t $$;
create function ta.put(f date, t date, r jsonb default null, force boolean default false) returns jsonb language sql as $$
  select public.tally_arc_put(jsonb_build_object('company', 'Co A', 'source', 'Co A old', 'from', f, 'to', t, 'rows', coalesce(r, ta.rows(f, t)), 'force', force)) $$;
create function ta.begin(c text, s text, f date, t date) returns jsonb language sql as $$
  select public.tally_arc_begin(jsonb_build_object('company', c, 'source', s, 'from', f, 'to', t, 'ledgers',
    '[{"name":"Cash","parent":"Cash-in-hand","opening":-100},{"name":"Bank","parent":"Bank Accounts","opening":0},{"name":"Party X","parent":"Sundry Debtors","opening":100},{"name":"Rent","parent":"Rent Group","opening":0}]'::jsonb)) $$;
create function ta.back() returns bigint language sql security definer as $$   -- vouchers that come back exactly as sent
  select count(*) from ta.src s join public.tally_arc_vouchers v on tally_arc_guid(v.pfx, v.gid) = s.guid
   where v.vdate = s.vdate and v.vno is not distinct from s.vno and v.narration is not distinct from s.narration and v.alter_id = s.alter_id and v.cancelled = s.cancelled
     and coalesce(v.amt, abs(v.a1)) / 100.0 = s.amount and tally_arc_entries(v) = s.entries
     and (select name from tally_arc_types where id = v.vt) = s.vtype and (select name from tally_arc_types where id = v.cc) is not distinct from s.counter_company $$;
create function ta.n() returns bigint language sql security definer as $$ select count(*) from public.tally_arc_vouchers $$;
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values ('Co A', 'live-1', '2023-01-02', 'Receipt', 5, '[]');
insert into public.tally_groups (company, name, parent) values ('Co A', 'Rent Group', 'Indirect Expenses');
select public.tally_arc_live_refresh();
grant usage on schema ta to authenticated; grant select on ta.src to authenticated; grant execute on all functions in schema ta to authenticated;

set t.role = 'admin'; set role authenticated;
select ta.fails($q$select ta.begin('Co A', 'x', '2021-01-01', '2022-12-31')$q$, 'bridge only', 'an Admin cannot load the archive');
select ta.fails($q$select ta.put('2021-01-01', '2021-01-31')$q$, 'bridge only', 'an Admin cannot write vouchers');
select ta.fails($q$select * from public.tally_arc_vouchers$q$, 'permission denied', 'the tables cannot be read directly');
select ta.fails($q$select * from public.tally_arc_lines$q$, 'permission denied', 'the line view cannot be read directly');
set t.role = 'bridge';
select ta.fails($q$select ta.begin('Co A', 'Co A old', '2021-01-01', '2023-01-02')$q$, 'must end before', 'the archive cannot reach into the live data');
select ta.fails($q$select ta.begin('Nobody', 'x', '2021-01-01', '2021-12-31')$q$, 'not in the app', 'unknown company');
select ta.fails($q$select ta.put('2021-01-01', '2021-01-31')$q$, 'not registered', 'vouchers before the source is registered');
select ta.begin('Co A', 'Co A old', '2021-01-01', '2022-12-31');
select ta.fails($q$select ta.begin('Co A', 'Co A older', '2020-01-01', '2021-01-01')$q$, 'already covers', 'two Tally files over the same days');
select ta.expect((ta.put('2021-01-01', '2021-06-30')->>'stored')::int = (select count(*) from ta.src where vdate <= '2021-06-30'), 'first part stored, count comes back');
select ta.put('2021-07-01', '2022-12-31');
select ta.expect(ta.n() = 600 and ta.back() = 600, 'all 600 vouchers come back exactly as sent');
select ta.expect((r->>'written')::int = 0 and (r->>'removed')::int = 0 and ta.n() = 600, 'the same days again: nothing written, nothing doubled') from (select ta.put('2021-01-01', '2022-12-31') r) x;
select ta.expect((select sum((v->>0)::int) = 600 and sum((v->>1)::numeric) = (r->>'debit')::numeric and count(*) = 4 from jsonb_each(r->'types') t(k, v)), 'count and debit per voucher type come back') from (select ta.put('2021-01-01', '2022-12-31') r) x;
select ta.expect((r->>'debit')::numeric = (select sum(amount) from ta.src), 'debit total comes back') from (select ta.put('2021-01-01', '2022-12-31') r) x;
select ta.fails($q$select ta.put('2021-01-01', '2021-12-31', '[]')$q$, 'missing from Tally', 'an empty answer from Tally does not empty the archive');
select ta.expect(ta.n() = 600, 'still 600');
select ta.expect((ta.put('2021-01-02', '2021-01-02', '[]')->>'removed')::int = 1 and ta.n() = 599, 'one voucher deleted in Tally is removed');
select ta.put('2021-01-02', '2021-01-02');
select ta.fails($q$select ta.put('2021-02-01', '2021-02-02', ta.rows('2021-02-01', '2021-02-05'))$q$, 'outside the days', 'a voucher outside the days sent');
select ta.fails($q$select ta.put('2020-12-01', '2021-01-05')$q$, 'outside the period', 'days outside the source');
select ta.fails($q$select ta.begin('Co A', 'Co A old', '2021-06-01', '2022-12-31')$q$, 'shorter than', 'the period cannot shrink over loaded vouchers');
select ta.expect(ta.back() = 600, 'everything still exact after the refused uploads');

set t.role = 'staff';
select ta.fails($q$select public.tally_arc_status()$q$, 'admin or boss', 'staff cannot see the list');
select ta.fails($q$select public.tally_arc_search()$q$, 'admin only', 'staff cannot search');
select ta.fails($q$select public.tally_arc_book('Co A','Cash','2021-01-01','2021-12-31')$q$, 'admin or boss', 'staff cannot open a ledger');
select ta.fails($q$select public.tally_arc_check('Co A')$q$, 'admin or boss', 'staff cannot see the check');
select ta.fails($q$select public.tally_arc_year('Co A', 2021)$q$, 'admin or boss', 'staff cannot see a year');
select ta.fails($q$select public.tally_arc_live_refresh()$q$, 'permission denied', 'nobody can start the count from outside');
set t.role = 'admin';
select ta.expect((s->'years'->0->>'days_read')::int = 365 and (s->'years'->0->>'days')::int = 365 and (s->'years'->1->>'year')::int = 2022
  and (s->'years'->0->>'vouchers')::int + (s->'years'->1->>'vouchers')::int = 600, 'list: years, days read, vouchers') from (select public.tally_arc_status()->'sources'->0 s) x;
select ta.expect((public.tally_arc_search()->>'total')::int = 600 and jsonb_array_length(public.tally_arc_search()->'rows') = 50, 'search: all, first page');
select ta.expect(r->'entries' = s.entries and r->>'guid' = s.guid and r->>'company' = 'Co A' and (r->>'amount')::numeric = s.amount and r->>'counter_company' is not distinct from s.counter_company, 'search row equals the voucher ' || s.guid)
  from (select public.tally_arc_search('narr % _ 121')->'rows'->0 r) x, ta.src s where s.narration = 'narr % _ 121';
select ta.expect((public.tally_arc_search('party x', 'Co A', 'Payment', '2021-01-01', '2021-12-31', false)->>'total')::int
  = (select count(*) from ta.src where entries::text ilike '%party x%' and vtype = 'Payment' and vdate <= '2021-12-31' and not cancelled), 'search by ledger with filters');
select ta.expect((public.tally_arc_search('1,000.25')->>'total')::int = (select count(*) from ta.src where amount = 1000.25), 'search by amount');
create temp table want as select sum(greatest(-a, 0)) dr, sum(greatest(a, 0)) cr, count(*) n from (select (e->>'amount')::numeric a from ta.src, jsonb_array_elements(entries) e
  where e->>'ledger' = 'Cash' and not cancelled and vtype <> 'Sales Order' and vdate between '2021-06-01' and '2022-03-31') q;
create temp table before_ as select sum((e->>'amount')::numeric) a from ta.src, jsonb_array_elements(entries) e where e->>'ledger' = 'Cash' and not cancelled and vtype <> 'Sales Order' and vdate < '2021-06-01';
select ta.expect((b->>'n')::int = n and (b->>'dr')::numeric = round(dr, 2) and (b->>'cr')::numeric = round(cr, 2) and (b->>'opening')::numeric = round(-100 + a, 2)
  and jsonb_array_length(b->'rows') = n, 'ledger statement: opening, debit, credit, lines') from (select public.tally_arc_book('Co A', 'Cash', '2021-06-01', '2022-03-31') b) x, want, before_;
select ta.expect((select sum((y->>'n')::int) from jsonb_array_elements(public.tally_arc_year('Co A', 2021)) y) = (select count(*) from ta.src where vdate <= '2021-12-31')
  and (select sum((y->>'debit')::numeric) from jsonb_array_elements(public.tally_arc_year('Co A', 2021)) y) = (select sum(amount) from ta.src where vdate <= '2021-12-31'), 'one year per voucher type');
select ta.expect(public.tally_arc_status()->'types' = '["Journal", "Payment", "Receipt", "Sales Order"]', 'voucher types for the filter, without company names');
select ta.expect(public.tally_arc_status()->'live'->'Co A'->>'2023' = '1', 'live vouchers per year in the list');
select ta.expect(not (c->>'checked')::boolean and (c->>'complete')::boolean and (c->>'ledgers')::int = 0, 'without Tally closings nothing is called checked') from (select public.tally_arc_check('Co A')->0 c) x;
reset role;
-- closing of the archive against Tally's own closing on the last day
update public.tally_arc_ledgers l set closing = coalesce(opening, 0) + coalesce((select sum(amount) from public.tally_arc_lines where ledger = l.id), 0) where l.name <> 'Rent';
set role authenticated;
select ta.expect((c->>'checked')::boolean and (c->>'different')::int = 0 and (c->>'ledgers')::int = 3 and (c->>'pl_ledgers')::int = 1, 'closing equals Tally') from (select public.tally_arc_check('Co A')->0 c) x;
reset role;
insert into public.tally_arc_ledgers (src, name, parent, opening, closing) select id, 'Profit & Loss A/c', null, 0, 5000 from public.tally_arc_sources where source = 'Co A old';
set role authenticated;
select ta.expect((c->>'different')::int = 0 and (c->>'ledgers')::int = 3 and (c->>'pl_ledgers')::int = 2, 'the balance Tally computes itself is counted apart') from (select public.tally_arc_check('Co A')->0 c) x;
reset role; update public.tally_arc_ledgers set closing = closing + 10 where name = 'Bank'; set role authenticated;
select ta.expect((c->>'different')::int = 1 and (c->>'difference')::numeric = 10 and c->'rows'->0->>'ledger' = 'Bank', 'a wrong closing is named') from (select public.tally_arc_check('Co A')->0 c) x;
reset role; update public.tally_arc_days set days = days & ~1 where m = '2022-12-01'; set role authenticated;
select ta.expect(not (c->>'complete')::boolean and (c->>'different')::int = 0, 'a day missing: not complete, no differences claimed') from (select public.tally_arc_check('Co A')->0 c) x;
reset role;
-- a comparison that fails saves nothing and marks no day as read
set t.role = 'bridge'; set role authenticated;
create function pg_temp.want(d numeric) returns jsonb language sql as $$ select public.tally_arc_put(jsonb_build_object('company', 'Co A', 'source', 'Co A old', 'from', '2022-12-01', 'to', '2022-12-01',
  'rows', '[{"guid":"w1","vdate":"2022-12-01","vtype":"Receipt","amount":5.50,"entries":[]}]'::jsonb, 'want', jsonb_build_object('Receipt', jsonb_build_array(1, d)))) $$;
select ta.fails('select pg_temp.want(6)', 'nothing saved', 'a debit that differs is refused');
select ta.expect(ta.n() = 600 and not (public.tally_arc_check('Co A')->0->>'complete')::boolean, 'nothing saved, the day is still to be read');
select ta.expect((pg_temp.want(5.5)->>'stored')::int = 1, 'the right debit is saved');
select ta.expect((public.tally_arc_check('Co A')->0->>'complete')::boolean, 'and the day counts as read');
-- empty days outside a changed period no longer count as read
select ta.begin('Co A', 'Co A old', '2021-01-01', '2022-12-15');
select ta.expect((public.tally_arc_check('Co A')->0->>'complete')::boolean, 'a shorter period is still complete');
select ta.begin('Co A', 'Co A old', '2021-01-01', '2022-12-31');
select ta.expect(not (public.tally_arc_check('Co A')->0->>'complete')::boolean, 'the days cut off are to be read again');
reset role;
-- live data that later reaches further back: no voucher twice in the search
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries) values ('Co A', 'live-0', '2022-01-01', 'Receipt', 5, '[]');
set t.role = 'admin'; set role authenticated;
select ta.expect((public.tally_arc_search()->>'total')::int = (select count(*) from ta.src where vdate < '2022-01-01'), 'days now in the live table are not listed from the archive');
reset role; delete from public.tally_vouchers where guid = 'live-0';
-- the size stop
create or replace function public.tally_arc_limit() returns bigint language sql immutable as $$ select 1::bigint $$;
set t.role = 'bridge'; set role authenticated;
select ta.fails($q$select ta.put('2021-01-01', '2021-01-31')$q$, 'archive stopped', 'over the size limit nothing more is written');
reset role;
select ta.expect((select count(*) = 1 from public.tally_vouchers where company = 'Co A'), 'the live vouchers were not touched');
