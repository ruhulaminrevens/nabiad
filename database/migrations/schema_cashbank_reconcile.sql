-- Cash & Bank: Tally <-> app reconcile (migration order 41).
-- Apply after schema_cashbank_collection_posting.sql (order 40) and schema_group_bi.sql (order 38).
--
-- What this file adds (owner decisions, 2026-12-02):
-- 1. bank_tally_map: app bank account (accounts.code) -> Tally bank ledger in "Nabiad-Cash & Bank".
--    The app's Bank Closing is the bank statement balance and Tally is the book balance, so the two
--    totals differ by old opening differences. The DAILY MOVEMENT (closing - previous closing) is
--    what is compared: bank_tally_daily(from, to).
-- 2. bank_tally_fill_drafts(from, to, dry): for dates with no saved closing, writes a Bank Closing
--    DRAFT (balance_drafts, updated_by 'Tally sync') = last saved closing before `from` + Tally
--    movement up to that date, for mapped daily accounts. Staff check the statement and Save;
--    nothing becomes final by itself. A date that already has a saved closing or a draft is skipped.
-- 3. cash_tally_sync_from_mirror(from, to, dry): copies Cash-ledger Receipt/Payment vouchers of
--    "Nabiad-Cash & Bank" from the Bridge mirror into cash_tally_vouchers (the Cash Book's Tally
--    part, until now filled by the Excel import). Ref is "(No. :<voucher no>)", like the recent
--    imports. Existing rows (and their Cash Book edits / party names) are never changed. A day side
--    that was filled by the old XLSX import (refs XLSX-...) is skipped, so nothing is counted twice.
--    A cron job runs it for the last 14 days every 15 minutes.
-- 4. ic_links + ic_auto_match / ic_summary / ic_unmatched / ic_set: inter-company vouchers between
--    Nabiad-Cash & Bank and each unit (tally_vouchers.counter_company, set by the Bridge) are paired:
--    same GUID, then same date + same amount (auto); a unique same-amount pair within 3 days is
--    'suggested' for the Admin to confirm. The Admin can link by hand, mark a voucher as missing on
--    the other side, or ignore it. A cron job re-runs the auto match every 30 minutes.
--
-- Access: Admin and Boss read; only the Admin changes links, the map, drafts and the sync.
-- Backups made by this file (before any data is written): cash_tally_vouchers_backup_20261202,
-- balance_drafts_backup_20261202.
--
-- Activation (separate, owner-approved step; the map rows contain real ledger names and are kept
-- out of this public repository): run the activation SQL from the project files, which seeds
-- bank_tally_map, then calls bank_tally_fill_drafts and cash_tally_sync_from_mirror.
--
-- Rollback:
--   select cron.unschedule('cash_tally_sync'); select cron.unschedule('ic_auto_match');
--   delete from public.balance_drafts where updated_by = 'Tally sync';
--   delete from public.cash_tally_vouchers t where not exists (select 1 from public.cash_tally_vouchers_backup_20261202 b
--     where (b.date, b.type, b.ref) = (t.date, t.type, t.ref));
--   drop function public.bank_tally_daily(date, date), public.bank_tally_fill_drafts(date, date, boolean),
--     public.bank_tally_map_set(text, text), public.cash_tally_sync_from_mirror(date, date, boolean),
--     public.cash_tally_day_check(date, date), public.ic_auto_match(date), public.ic_summary(date, date),
--     public.ic_unmatched(text, date, date), public.ic_set(text, text, text, text, text);
--   drop table public.ic_links, public.bank_tally_map;

begin;

-- 0) backups of the tables this file can write to
create table if not exists public.cash_tally_vouchers_backup_20261202 as table public.cash_tally_vouchers;
create table if not exists public.balance_drafts_backup_20261202 as table public.balance_drafts;
alter table public.cash_tally_vouchers_backup_20261202 enable row level security;
alter table public.balance_drafts_backup_20261202 enable row level security;
revoke all on public.cash_tally_vouchers_backup_20261202, public.balance_drafts_backup_20261202 from public, anon, authenticated;

create or replace function public.recon_is_system() returns boolean
language sql stable set search_path = '' as $$
  -- cron / SQL Editor: no end-user JWT
  select coalesce(current_setting('request.jwt.claims', true), '') in ('', 'null')
$$;
revoke all on function public.recon_is_system() from public, anon, authenticated;

-- 1) bank account -> Tally ledger map
create table if not exists public.bank_tally_map (
  code text primary key references public.accounts(code) on update cascade on delete cascade,
  ledger text not null check (length(btrim(ledger)) between 1 and 300),
  company text not null default 'Nabiad-Cash & Bank',
  updated_by text,
  updated_at timestamptz not null default now()
);
alter table public.bank_tally_map enable row level security;
revoke all on public.bank_tally_map from public, anon, authenticated;
grant select on public.bank_tally_map to authenticated;
drop policy if exists bank_tally_map_read on public.bank_tally_map;
create policy bank_tally_map_read on public.bank_tally_map for select to authenticated
  using ((select public.my_role()) in ('admin', 'boss'));

create or replace function public.bank_tally_map_set(p_code text, p_ledger text)
returns void language plpgsql security definer set search_path = public as $$
declare who text := (select name from profiles where id = auth.uid());
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if nullif(btrim(p_ledger), '') is null then
    delete from bank_tally_map where code = p_code;
  else
    if not exists (select 1 from tally_ledgers where company = 'Nabiad-Cash & Bank' and name = btrim(p_ledger)) then
      raise exception 'unknown_tally_ledger';
    end if;
    insert into bank_tally_map(code, ledger, updated_by, updated_at) values (p_code, btrim(p_ledger), who, now())
      on conflict (code) do update set ledger = excluded.ledger, updated_by = excluded.updated_by, updated_at = now();
  end if;
  insert into audit_log(user_name, tbl, action, row_key, new)
    values (who, 'bank_tally_map', 'update', p_code, jsonb_build_object('ledger', nullif(btrim(p_ledger), '')));
end $$;
revoke all on function public.bank_tally_map_set(text, text) from public, anon;
grant execute on function public.bank_tally_map_set(text, text) to authenticated;

-- Tally movement per mapped account and day (positive = money into the account)
create or replace function public.bank_tally_moves(p_from date, p_to date)
returns table(code text, vdate date, mv numeric, n integer)
language sql stable security definer set search_path = public as $$
  select m.code, v.vdate, round(sum(-(e->>'amount')::numeric), 2), count(distinct v.guid)::int
  from bank_tally_map m
  join tally_vouchers v on v.company = m.company and v.vdate between p_from and p_to and not v.deleted and not v.cancelled
  cross join lateral jsonb_array_elements(v.entries) e
  where e->>'ledger' = m.ledger
  group by m.code, v.vdate
$$;
revoke all on function public.bank_tally_moves(date, date) from public, anon, authenticated;

-- 2) daily comparison: app movement vs Tally movement (kind 'app'), and Tally days after the
--    last saved closing (kind 'gap', app columns null)
create or replace function public.bank_tally_daily(p_from date, p_to date)
returns table(code text, d date, prev_date date, app_total numeric, app_mv numeric, tally_mv numeric, tally_n integer, diff numeric, kind text)
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'invalid_range'; end if;
  return query
  -- Each Tally day is put in the bucket of the first saved closing on or after it (same day counts),
  -- so a closing's Tally movement is everything since the previous closing, without a nested scan.
  with t as materialized (select * from bank_tally_moves(p_from - 60, p_to)),
  a as materialized (
    select b.code, b.date, b.total, lag(b.date) over w as pd, b.total - lag(b.total) over w as mv
    from balances b join bank_tally_map m on m.code = b.code
    where b.date between p_from - 60 and p_to
    window w as (partition by b.code order by b.date)),
  ev as (
    select t.code, t.vdate as dt, 0 as ord, t.mv, t.n from t
    union all
    select a.code, a.date, 1, null::numeric, null::int from a),
  g as (select ev.*, sum(ev.ord) over (partition by ev.code order by ev.dt, ev.ord rows unbounded preceding) - ev.ord + 1 as b from ev),
  tb as (select g.code, g.b, sum(g.mv) as mv, sum(g.n)::int as n from g where g.ord = 0 group by g.code, g.b),
  ab as (select g.code, g.dt, g.b from g where g.ord = 1),
  nb as (select ab.code, max(ab.b) as nmax from ab group by ab.code)
  select a.code, a.date, a.pd, a.total, a.mv, coalesce(tb.mv, 0), coalesce(tb.n, 0), round(a.mv - coalesce(tb.mv, 0), 2), 'app'::text
  from a
  join ab on ab.code = a.code and ab.dt = a.date
  left join tb on tb.code = a.code and tb.b = ab.b
  where a.date >= p_from and a.pd is not null
  union all
  select g.code, g.dt, null, null, null, g.mv, g.n, null, 'gap'::text
  from g left join nb on nb.code = g.code
  where g.ord = 0 and g.dt >= p_from and g.b > coalesce(nb.nmax, 0);
end $$;
revoke all on function public.bank_tally_daily(date, date) from public, anon;
grant execute on function public.bank_tally_daily(date, date) to authenticated;

-- 3) Bank Closing drafts for dates without a saved closing
create or replace function public.bank_tally_fill_drafts(p_from date, p_to date, p_dry boolean default true)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d date; drow jsonb; out_days jsonb := '[]'; skipped jsonb := '[]';
begin
  if not recon_is_system() and my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then raise exception 'invalid_range'; end if;
  -- anchor = last saved closing before p_from, per mapped daily account; Tally moves read once
  create temp table if not exists _rc_anchor(code text, date date, total numeric) on commit drop;
  create temp table if not exists _rc_moves(code text, vdate date, mv numeric, n int) on commit drop;
  truncate _rc_anchor; truncate _rc_moves;
  insert into _rc_anchor
    select m.code, an.date, an.total from bank_tally_map m
    join accounts ac on ac.code = m.code and ac.daily and ac.status = 'Active'
    join lateral (select b.date, b.total from balances b where b.code = m.code and b.date < p_from order by b.date desc limit 1) an on true;
  insert into _rc_moves select * from bank_tally_moves(coalesce((select min(date) from _rc_anchor), p_from), p_to);
  for d in
    select distinct v.vdate from tally_vouchers v
    where v.company = 'Nabiad-Cash & Bank' and v.vdate between p_from and p_to and not v.deleted and not v.cancelled
    order by 1
  loop
    if exists (select 1 from balances where date = d) or exists (select 1 from balance_drafts where date = d) then
      skipped := skipped || to_jsonb(d);
      continue;
    end if;
    select jsonb_object_agg(x.code, jsonb_build_object('tot', x.tot, 'rem', 'Tally draft'))
    into drow
    from (
      select an.code, round(an.total + coalesce((select sum(t.mv) from _rc_moves t where t.code = an.code and t.vdate > an.date and t.vdate <= d), 0), 2) as tot
      from _rc_anchor an
    ) x;
    if drow is null then continue; end if;
    out_days := out_days || jsonb_build_object('date', d, 'accounts', (select count(*) from jsonb_object_keys(drow)));
    if not p_dry then
      insert into balance_drafts(date, data, updated_by, updated_at) values (d, drow, 'Tally sync', now());
    end if;
  end loop;
  if not p_dry then
    insert into audit_log(user_name, tbl, action, row_key, new)
      values (coalesce((select name from profiles where id = auth.uid()), 'system'), 'balance_drafts', 'insert',
        concat_ws(' .. ', p_from, p_to), jsonb_build_object('days', out_days, 'skipped', skipped));
  end if;
  return jsonb_build_object('dry', p_dry, 'days', out_days, 'skipped', skipped);
end $$;
revoke all on function public.bank_tally_fill_drafts(date, date, boolean) from public, anon;
grant execute on function public.bank_tally_fill_drafts(date, date, boolean) to authenticated;

-- 4) Cash Book: Tally cash vouchers from the mirror
create or replace function public.cash_tally_sync_from_mirror(p_from date, p_to date, p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lo date := greatest(p_from, date '2026-01-01'); hi date := least(p_to, (now() at time zone 'Asia/Dhaka')::date);
  added integer := 0; candidates integer := 0;
begin
  if not recon_is_system() and my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if lo is null or hi is null or hi < lo then return jsonb_build_object('added', 0, 'candidates', 0); end if;
  create temp table if not exists _cash_sync(date date, type text, ref text, ledger text, amount numeric) on commit drop;
  truncate _cash_sync;
  insert into _cash_sync
  select c.vdate, c.t, '(No. :' || c.vno || ')', btrim(c.led), abs(c.cash)
  from (
    select v.vdate, lower(v.vtype) as t, v.vno,
      (select sum((e->>'amount')::numeric) from jsonb_array_elements(v.entries) e where e->>'ledger' = 'Cash') as cash,
      (select e->>'ledger' from jsonb_array_elements(v.entries) e where e->>'ledger' <> 'Cash'
         order by abs((e->>'amount')::numeric) desc limit 1) as led
    from tally_vouchers v
    where v.company = 'Nabiad-Cash & Bank' and v.vtype in ('Receipt', 'Payment') and not v.deleted and not v.cancelled
      and v.vdate between lo and hi and nullif(btrim(v.vno), '') is not null
  ) c
  where c.cash is not null and abs(c.cash) > 0 and c.led is not null and length(btrim(c.led)) between 1 and 300
    -- a day side that came from the old XLSX import is complete already
    and not exists (select 1 from cash_tally_vouchers x where x.date = c.vdate and x.type = c.t and x.ref not like '(No. :%');
  get diagnostics candidates = row_count;
  delete from _cash_sync s using cash_tally_vouchers x where (x.date, x.type, x.ref) = (s.date, s.type, s.ref);
  if p_dry then
    return jsonb_build_object('dry', true, 'candidates', candidates,
      'new', (select coalesce(jsonb_agg(jsonb_build_object('date', date, 'type', type, 'n', n, 'amount', amt) order by date, type), '[]')
              from (select date, type, count(*) n, sum(amount) amt from _cash_sync group by 1, 2) g));
  end if;
  insert into cash_tally_vouchers(date, type, ref, ledger, amount)
    select date, type, ref, ledger, amount from _cash_sync on conflict do nothing;
  get diagnostics added = row_count;
  if added > 0 then
    insert into cashbook_ledgers(name, kind, created_by)
      select distinct on (lower(s.ledger)) s.ledger, 'both', 'Tally sync' from _cash_sync s
      order by lower(s.ledger), s.ledger
      on conflict (lower(name)) do nothing;
    insert into audit_log(user_name, tbl, action, row_key, new)
      values (coalesce((select name from profiles where id = auth.uid()), 'Tally sync'), 'cash_tally_vouchers', 'insert',
        concat_ws(' .. ', lo, hi), jsonb_build_object('added', added));
  end if;
  return jsonb_build_object('dry', false, 'candidates', candidates, 'added', added);
end $$;
revoke all on function public.cash_tally_sync_from_mirror(date, date, boolean) from public, anon;
grant execute on function public.cash_tally_sync_from_mirror(date, date, boolean) to authenticated;

-- Cash Book day check: app Tally cash vouchers vs mirror, per day and side
create or replace function public.cash_tally_day_check(p_from date, p_to date)
returns table(d date, type text, app_n integer, app_amt numeric, tally_n integer, tally_amt numeric, same boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  with m as (
    select v.vdate, lower(v.vtype) as t, count(*)::int as n,
      sum(abs((select sum((e->>'amount')::numeric) from jsonb_array_elements(v.entries) e where e->>'ledger' = 'Cash'))) as amt
    from tally_vouchers v
    where v.company = 'Nabiad-Cash & Bank' and v.vtype in ('Receipt', 'Payment') and not v.deleted and not v.cancelled
      and v.vdate between p_from and p_to
      and exists (select 1 from jsonb_array_elements(v.entries) e where e->>'ledger' = 'Cash')
    group by 1, 2),
  a as (select c.date as vdate, c.type as t, count(*)::int as n, sum(c.amount) as amt from cash_tally_vouchers c
        where c.date between p_from and p_to group by 1, 2)
  select coalesce(m.vdate, a.vdate), coalesce(m.t, a.t), coalesce(a.n, 0), coalesce(a.amt, 0), coalesce(m.n, 0), coalesce(m.amt, 0),
    coalesce(a.n, 0) = coalesce(m.n, 0) and abs(coalesce(a.amt, 0) - coalesce(m.amt, 0)) < 0.5
  from m full join a on a.vdate = m.vdate and a.t = m.t
  order by 1, 2;
end $$;
revoke all on function public.cash_tally_day_check(date, date) from public, anon;
grant execute on function public.cash_tally_day_check(date, date) to authenticated;

-- 5) inter-company links
create table if not exists public.ic_links (
  id bigserial primary key,
  unit_company text not null,
  cb_guid text,
  unit_guid text,
  status text not null check (status in ('auto', 'suggested', 'linked', 'missing_unit', 'missing_cb', 'ignored')),
  method text,
  note text check (note is null or length(note) <= 500),
  by_name text,
  at timestamptz not null default now(),
  check (cb_guid is not null or unit_guid is not null),
  check (status not in ('auto', 'suggested', 'linked') or (cb_guid is not null and unit_guid is not null))
);
create unique index if not exists ic_links_cb on public.ic_links (unit_company, cb_guid) where cb_guid is not null;
create unique index if not exists ic_links_unit on public.ic_links (unit_company, unit_guid) where unit_guid is not null;
alter table public.ic_links enable row level security;
revoke all on public.ic_links from public, anon, authenticated;
grant select on public.ic_links to authenticated;
drop policy if exists ic_links_read on public.ic_links;
create policy ic_links_read on public.ic_links for select to authenticated
  using ((select public.my_role()) in ('admin', 'boss'));

-- live inter-company vouchers on both sides (from 2026-01-01)
create or replace function public.ic_vouchers(p_from date, p_to date)
returns table(side text, unit_company text, guid text, vdate date, vtype text, vno text, amount numeric, narration text, ledgers text)
language sql stable security definer set search_path = public as $$
  select case when v.company = 'Nabiad-Cash & Bank' then 'cb' else 'unit' end,
    case when v.company = 'Nabiad-Cash & Bank' then v.counter_company else v.company end,
    v.guid, v.vdate, v.vtype, v.vno, v.amount, v.narration,
    (select string_agg(e->>'ledger', ' · ') from jsonb_array_elements(v.entries) e)
  from tally_vouchers v
  where v.vdate between p_from and p_to and not v.deleted and not v.cancelled
    and ((v.company = 'Nabiad-Cash & Bank' and v.counter_company is not null)
      or (v.company <> 'Nabiad-Cash & Bank' and v.counter_company = 'Nabiad-Cash & Bank'))
$$;
revoke all on function public.ic_vouchers(date, date) from public, anon, authenticated;

create or replace function public.ic_auto_match(p_from date default date '2026-01-01')
returns jsonb language plpgsql security definer set search_path = public as $$
declare g integer := 0; s integer := 0; q integer := 0; hi date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not recon_is_system() and my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  -- drop auto/suggested pairs whose voucher is gone (deleted, cancelled, or no longer inter-company)
  delete from ic_links l where l.status in ('auto', 'suggested') and (
    not exists (select 1 from tally_vouchers v where v.company = 'Nabiad-Cash & Bank' and v.guid = l.cb_guid
                and not v.deleted and not v.cancelled and v.counter_company = l.unit_company)
    or not exists (select 1 from tally_vouchers v where v.company = l.unit_company and v.guid = l.unit_guid
                and not v.deleted and not v.cancelled and v.counter_company = 'Nabiad-Cash & Bank'));
  create temp table if not exists _ic(side text, unit_company text, guid text, vdate date, vtype text, vno text, amount numeric, narration text, ledgers text) on commit drop;
  truncate _ic;
  insert into _ic select * from ic_vouchers(p_from, hi) x
    where not exists (select 1 from ic_links l where l.unit_company = x.unit_company
      and ((x.side = 'cb' and l.cb_guid = x.guid) or (x.side = 'unit' and l.unit_guid = x.guid)));
  -- a) same GUID (voucher shared between the two companies)
  insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name)
    select c.unit_company, c.guid, u.guid, 'auto', 'guid', 'auto'
    from _ic c join _ic u on u.side = 'unit' and c.side = 'cb' and u.unit_company = c.unit_company and u.guid = c.guid
    on conflict do nothing;
  get diagnostics g = row_count;
  delete from _ic x where exists (select 1 from ic_links l where l.unit_company = x.unit_company
      and ((x.side = 'cb' and l.cb_guid = x.guid) or (x.side = 'unit' and l.unit_guid = x.guid)));
  -- b) same date + same amount, paired in voucher-number order
  insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name)
    select c.unit_company, c.guid, u.guid, 'auto', 'date+amount', 'auto'
    from (select *, row_number() over (partition by unit_company, vdate, amount order by vno, guid) rn from _ic where side = 'cb') c
    join (select *, row_number() over (partition by unit_company, vdate, amount order by vno, guid) rn from _ic where side = 'unit') u
      on u.unit_company = c.unit_company and u.vdate = c.vdate and u.amount = c.amount and u.rn = c.rn
    on conflict do nothing;
  get diagnostics s = row_count;
  delete from _ic x where exists (select 1 from ic_links l where l.unit_company = x.unit_company
      and ((x.side = 'cb' and l.cb_guid = x.guid) or (x.side = 'unit' and l.unit_guid = x.guid)));
  -- c) same amount within 3 days, only when the pair is unique on both sides -> suggested
  insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name)
    select p.unit_company, p.cg, p.ug, 'suggested', 'amount±3d', 'auto'
    from (
      select c.unit_company, c.guid cg, u.guid ug,
        count(*) over (partition by c.unit_company, c.guid) nc, count(*) over (partition by u.unit_company, u.guid) nu
      from _ic c join _ic u on c.side = 'cb' and u.side = 'unit' and u.unit_company = c.unit_company
        and u.amount = c.amount and abs(u.vdate - c.vdate) <= 3
    ) p where p.nc = 1 and p.nu = 1
    on conflict do nothing;
  get diagnostics q = row_count;
  return jsonb_build_object('guid', g, 'same_day', s, 'suggested', q);
end $$;
revoke all on function public.ic_auto_match(date) from public, anon;
grant execute on function public.ic_auto_match(date) to authenticated;

create or replace function public.ic_summary(p_from date, p_to date)
returns table(unit_company text, cb_n integer, cb_amt numeric, unit_n integer, unit_amt numeric,
  matched_n integer, suggested_n integer, cb_open_n integer, cb_open_amt numeric, unit_open_n integer, unit_open_amt numeric, marked_n integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  with x as (
    select v.*, l.status from ic_vouchers(p_from, p_to) v
    left join ic_links l on l.unit_company = v.unit_company
      and ((v.side = 'cb' and l.cb_guid = v.guid) or (v.side = 'unit' and l.unit_guid = v.guid)))
  select x.unit_company,
    count(*) filter (where side = 'cb')::int, coalesce(sum(amount) filter (where side = 'cb'), 0),
    count(*) filter (where side = 'unit')::int, coalesce(sum(amount) filter (where side = 'unit'), 0),
    count(*) filter (where side = 'cb' and status in ('auto', 'linked'))::int,
    count(*) filter (where side = 'cb' and status = 'suggested')::int,
    count(*) filter (where side = 'cb' and status is null)::int, coalesce(sum(amount) filter (where side = 'cb' and status is null), 0),
    count(*) filter (where side = 'unit' and status is null)::int, coalesce(sum(amount) filter (where side = 'unit' and status is null), 0),
    count(*) filter (where status in ('missing_unit', 'missing_cb', 'ignored'))::int
  from x group by x.unit_company order by 2 desc;
end $$;
revoke all on function public.ic_summary(date, date) from public, anon;
grant execute on function public.ic_summary(date, date) to authenticated;

create or replace function public.ic_unmatched(p_company text, p_from date, p_to date)
returns table(side text, guid text, vdate date, vtype text, vno text, amount numeric, narration text, ledgers text,
  status text, pair_guid text, note text, by_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  select v.side, v.guid, v.vdate, v.vtype, v.vno, v.amount, v.narration, v.ledgers, l.status,
    case when v.side = 'cb' then l.unit_guid else l.cb_guid end, l.note, l.by_name
  from ic_vouchers(p_from, p_to) v
  left join ic_links l on l.unit_company = v.unit_company
    and ((v.side = 'cb' and l.cb_guid = v.guid) or (v.side = 'unit' and l.unit_guid = v.guid))
  where v.unit_company = p_company and (l.status is null or l.status not in ('auto', 'linked'))
  order by v.vdate, v.amount desc, v.side
  limit 2000;
end $$;
revoke all on function public.ic_unmatched(text, date, date) from public, anon;
grant execute on function public.ic_unmatched(text, date, date) to authenticated;

-- p_action: 'link' (cb + unit), 'confirm' (suggested -> linked), 'missing' (one side), 'ignore' (one side), 'clear'
create or replace function public.ic_set(p_action text, p_company text, p_cb_guid text, p_unit_guid text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare who text := (select name from profiles where id = auth.uid()); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if p_cb_guid is not null and not exists (select 1 from tally_vouchers where company = 'Nabiad-Cash & Bank' and guid = p_cb_guid
      and counter_company = p_company) then raise exception 'ic_unknown_voucher'; end if;
  if p_unit_guid is not null and not exists (select 1 from tally_vouchers where company = p_company and guid = p_unit_guid
      and counter_company = 'Nabiad-Cash & Bank') then raise exception 'ic_unknown_voucher'; end if;
  delete from ic_links where unit_company = p_company
    and ((p_cb_guid is not null and cb_guid = p_cb_guid) or (p_unit_guid is not null and unit_guid = p_unit_guid));
  if p_action in ('link', 'confirm') then
    if p_cb_guid is null or p_unit_guid is null then raise exception 'ic_need_both'; end if;
    insert into ic_links(unit_company, cb_guid, unit_guid, status, method, note, by_name)
      values (p_company, p_cb_guid, p_unit_guid, 'linked', p_action, n, who);
  elsif p_action in ('missing', 'ignore') then
    if (p_cb_guid is null) = (p_unit_guid is null) then raise exception 'ic_need_one'; end if;
    insert into ic_links(unit_company, cb_guid, unit_guid, status, method, note, by_name)
      values (p_company, p_cb_guid, p_unit_guid,
        case when p_action = 'ignore' then 'ignored' when p_cb_guid is not null then 'missing_unit' else 'missing_cb' end, 'manual', n, who);
  elsif p_action <> 'clear' then
    raise exception 'ic_bad_action';
  end if;
  insert into audit_log(user_name, tbl, action, row_key, new)
    values (who, 'ic_links', p_action, concat_ws(' · ', p_company, p_cb_guid, p_unit_guid), jsonb_build_object('note', n));
end $$;
revoke all on function public.ic_set(text, text, text, text, text) from public, anon;
grant execute on function public.ic_set(text, text, text, text, text) to authenticated;

-- 6) schedules (cron.schedule with an existing name updates that job)
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('cash_tally_sync', '4,19,34,49 * * * *',
      $c$select public.cash_tally_sync_from_mirror(((now() at time zone 'Asia/Dhaka')::date - 14), (now() at time zone 'Asia/Dhaka')::date, false)$c$);
    perform cron.schedule('ic_auto_match', '11,41 * * * *', $c$select public.ic_auto_match(date '2026-01-01')$c$);
  end if;
end $$;

commit;
