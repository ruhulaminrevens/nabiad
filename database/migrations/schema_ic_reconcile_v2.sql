-- Inter-company reconcile v2 (migration order 44). Apply after schema_cashbook_ledger_tally.sql (order 43).
--
-- What this file changes (owner request, 2026-12-03):
-- 1. Speed: the Inter-company tab timed out for a whole year ("canceling statement due to statement
--    timeout"). ic_vouchers now reads the two sides with two index-friendly queries, and
--    ic_summary / ic_unmatched join ic_links on equal keys instead of an OR condition
--    (about 7 s -> well under 1 s for 01.01.2026 to today).
-- 2. Group links: several vouchers on one side can be linked to one or more on the other side
--    (for example one Cash & Bank receipt of 2,50,000 = five unit receipts). ic_links gets
--    status 'grouped' and a grp id, one row per voucher. ic_link_group() is Admin only; when the
--    two totals differ by 1 Taka or more a note is required. Clearing any voucher of a group
--    reopens the whole group.
-- 3. Narration-aware matching: when several vouchers have the same date and amount, the pair is
--    chosen by the narration and the party ledger names (exact narration, then shared words such
--    as "Brother" <-> "Brothers Trade Center"), not by voucher-number order. A pair is only made
--    when it is the single best choice on both sides. Ties that stay unclear become 'suggested'
--    for the Admin. Same amount within 3 days: 'suggested', or automatic when the narration is
--    the same on both sides and the pair is the single best choice.
-- 4. ic_list(company, from, to, mode): open vouchers or everything (with pair / group, method).
--    ic_confirm_all(): the Admin confirms every suggested pair of a company in a period.
-- 5. One-time re-match: automatic same-date pairs made by voucher-number order and all suggested
--    pairs are made again with the new rules. Pairs the Admin linked, confirmed or marked are kept.
--
-- Backup made by this file before anything is written: ic_links_backup_20261203.
-- Rollback:
--   begin;
--   delete from public.ic_links;
--   alter table public.ic_links drop constraint if exists ic_links_status_chk, drop constraint if exists ic_links_pair_chk,
--     drop constraint if exists ic_links_grp_chk;
--   alter table public.ic_links drop column if exists grp;
--   alter table public.ic_links add constraint ic_links_status_check check (status in ('auto', 'suggested', 'linked', 'missing_unit', 'missing_cb', 'ignored')),
--     add constraint ic_links_check1 check (status not in ('auto', 'suggested', 'linked') or (cb_guid is not null and unit_guid is not null));
--   insert into public.ic_links select * from public.ic_links_backup_20261203;
--   drop function public.ic_link_group(text, text[], text[], text), public.ic_confirm_all(text, date, date),
--     public.ic_list(text, date, date, text), public.ic__pair(integer), public.ic_words(text);
--   -- then re-apply section 5 of schema_cashbank_reconcile.sql (order 41) for the old function bodies
--   commit;

begin;

-- 0) backup (first apply only; it holds the links as they were before v2)
create table if not exists public.ic_links_backup_20261203 as table public.ic_links;
alter table public.ic_links_backup_20261203 enable row level security;
revoke all on public.ic_links_backup_20261203 from public, anon, authenticated;

-- 1) group links
alter table public.ic_links add column if not exists grp uuid;
alter table public.ic_links drop constraint if exists ic_links_status_check, drop constraint if exists ic_links_check1,
  drop constraint if exists ic_links_status_chk, drop constraint if exists ic_links_pair_chk, drop constraint if exists ic_links_grp_chk;
alter table public.ic_links
  add constraint ic_links_status_chk check (status in ('auto', 'suggested', 'linked', 'grouped', 'missing_unit', 'missing_cb', 'ignored')),
  add constraint ic_links_pair_chk check (status not in ('auto', 'suggested', 'linked') or (cb_guid is not null and unit_guid is not null)),
  add constraint ic_links_grp_chk check ((status = 'grouped') = (grp is not null)
    and (status <> 'grouped' or ((cb_guid is null) <> (unit_guid is null))));
create index if not exists ic_links_grp on public.ic_links (grp) where grp is not null;

-- 2) words used to compare narrations and party ledgers (first 4 letters, common words left out)
create or replace function public.ic_words(t text) returns text[]
language sql immutable parallel safe set search_path = public as $$
  select coalesce(array_agg(distinct left(w, 4)), '{}')
  from regexp_split_to_table(lower(coalesce(t, '')), '[^a-z0-9]+') w
  where length(w) >= 3 and w !~ '^[0-9]+$'
    and w not in ('nabiad', 'cash', 'bank', 'ltd', 'limited', 'the', 'and', 'from', 'for', 'via', 'paid', 'received', 'receipt',
      'payment', 'amount', 'taka', 'vai', 'bhai', 'sir', 'store', 'stores', 'trade', 'traders', 'trading', 'enterprise', 'ent',
      'company', 'market', 'bazar', 'bazaar', 'customer', 'party', 'against', 'bill', 'adjust', 'adjustment', 'chawkbazar', 'dhaka')
$$;
grant execute on function public.ic_words(text) to authenticated;

-- 3) live inter-company vouchers on both sides; party = ledgers other than Cash and the two company ledgers
drop function if exists public.ic_vouchers(date, date);
create function public.ic_vouchers(p_from date, p_to date)
returns table(side text, unit_company text, guid text, vdate date, vtype text, vno text, amount numeric, narration text, ledgers text, party text)
language sql stable security definer set search_path = public as $$
  select 'cb', v.counter_company, v.guid, v.vdate, v.vtype, v.vno, v.amount, v.narration,
    (select string_agg(e->>'ledger', ' · ') from jsonb_array_elements(v.entries) e),
    (select string_agg(e->>'ledger', ' · ') from jsonb_array_elements(v.entries) e
      where lower(e->>'ledger') not in ('cash', lower(v.counter_company), 'nabiad-cash & bank'))
  from tally_vouchers v
  where v.company = 'Nabiad-Cash & Bank' and v.vdate between p_from and p_to and v.counter_company is not null
    and not v.deleted and not v.cancelled
  union all
  select 'unit', v.company, v.guid, v.vdate, v.vtype, v.vno, v.amount, v.narration,
    (select string_agg(e->>'ledger', ' · ') from jsonb_array_elements(v.entries) e),
    (select string_agg(e->>'ledger', ' · ') from jsonb_array_elements(v.entries) e
      where lower(e->>'ledger') not in ('cash', lower(v.company), 'nabiad-cash & bank'))
  from tally_vouchers v
  where v.counter_company = 'Nabiad-Cash & Bank' and v.company <> 'Nabiad-Cash & Bank' and v.vdate between p_from and p_to
    and not v.deleted and not v.cancelled
$$;
revoke all on function public.ic_vouchers(date, date) from public, anon, authenticated;

-- 4) one matching round over the temp table _ic (filled by ic_auto_match): a pair is made only when it
--    is the single best choice for both vouchers (narration score, then nearest date)
create or replace function public.ic__pair(p_days integer) returns integer
language plpgsql set search_path = public as $$
declare n integer;
begin
  with p as (
    select c.unit_company, c.guid cg, u.guid ug, abs(u.vdate - c.vdate) dd,
      (case when length(c.nkey) >= 3 and c.nkey = u.nkey then 10 else 0 end)
        + (select count(*) from unnest(c.w) t where t = any(u.w))::int sc
    from _ic c join _ic u on c.side = 'cb' and u.side = 'unit' and u.unit_company = c.unit_company
      and u.amount = c.amount and abs(u.vdate - c.vdate) <= p_days),
  r as (select p.*, rank() over (partition by unit_company, cg order by sc desc, dd) rc,
                    rank() over (partition by unit_company, ug order by sc desc, dd) ru from p),
  t as (select r.*, count(*) over (partition by unit_company, cg, rc) nc, count(*) over (partition by unit_company, ug, ru) nu from r)
  insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name)
  select unit_company, cg, ug,
    case when p_days = 0 or sc >= 10 then 'auto' else 'suggested' end,
    case when p_days = 0 then 'date+amount' else 'amount±3d' end || case when sc >= 10 then '+narration' when sc > 0 then '+name' else '' end,
    'auto'
  from t where rc = 1 and ru = 1 and nc = 1 and nu = 1
  on conflict do nothing;
  get diagnostics n = row_count;
  if n > 0 then
    delete from _ic x where x.side = 'cb' and exists (select 1 from ic_links l where l.unit_company = x.unit_company and l.cb_guid = x.guid);
    delete from _ic x where x.side = 'unit' and exists (select 1 from ic_links l where l.unit_company = x.unit_company and l.unit_guid = x.guid);
  end if;
  return n;
end $$;
revoke all on function public.ic__pair(integer) from public, anon, authenticated;

create or replace function public.ic_auto_match(p_from date default date '2026-01-01')
returns jsonb language plpgsql security definer set search_path = public as $$
declare g integer := 0; s integer := 0; q integer := 0; a integer := 0; n integer; i integer;
  hi date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not recon_is_system() and my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  -- drop auto/suggested pairs whose voucher is gone (deleted, cancelled, or no longer inter-company)
  delete from ic_links l where l.status in ('auto', 'suggested') and (
    not exists (select 1 from tally_vouchers v where v.company = 'Nabiad-Cash & Bank' and v.guid = l.cb_guid
                and not v.deleted and not v.cancelled and v.counter_company = l.unit_company)
    or not exists (select 1 from tally_vouchers v where v.company = l.unit_company and v.guid = l.unit_guid
                and not v.deleted and not v.cancelled and v.counter_company = 'Nabiad-Cash & Bank'));
  drop table if exists _ic;
  create temp table _ic on commit drop as
    select x.*, lower(regexp_replace(coalesce(x.narration, ''), '[^a-zA-Z0-9]+', '', 'g')) nkey,
      ic_words(concat_ws(' ', x.narration, x.party)) w
    from ic_vouchers(p_from, hi) x
    where not (x.side = 'cb' and exists (select 1 from ic_links l where l.unit_company = x.unit_company and l.cb_guid = x.guid))
      and not (x.side = 'unit' and exists (select 1 from ic_links l where l.unit_company = x.unit_company and l.unit_guid = x.guid));
  -- a) same GUID (voucher shared between the two companies)
  insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name)
    select c.unit_company, c.guid, u.guid, 'auto', 'guid', 'auto'
    from _ic c join _ic u on u.side = 'unit' and c.side = 'cb' and u.unit_company = c.unit_company and u.guid = c.guid
    on conflict do nothing;
  get diagnostics g = row_count;
  delete from _ic x where x.side = 'cb' and exists (select 1 from ic_links l where l.unit_company = x.unit_company and l.cb_guid = x.guid);
  delete from _ic x where x.side = 'unit' and exists (select 1 from ic_links l where l.unit_company = x.unit_company and l.unit_guid = x.guid);
  -- b) same date + same amount, best narration match on both sides (rounds until nothing changes)
  for i in 1..25 loop n := ic__pair(0); s := s + n; exit when n = 0; end loop;
  -- c) same amount within 3 days: suggested (automatic when the narration is the same)
  for i in 1..25 loop n := ic__pair(3); exit when n = 0; end loop;
  select count(*) filter (where status = 'suggested'), count(*) filter (where status = 'auto') into q, a
    from ic_links where by_name = 'auto' and method like 'amount±3d%' and at = now();  -- rows made by this run (same transaction time)
  -- d) same date + same amount still unclear (several equal candidates): suggested in voucher-number order
  insert into ic_links(unit_company, cb_guid, unit_guid, status, method, by_name)
    select c.unit_company, c.guid, u.guid, 'suggested', 'date+amount (tie)', 'auto'
    from (select *, row_number() over (partition by unit_company, vdate, amount order by vno, guid) rn from _ic where side = 'cb') c
    join (select *, row_number() over (partition by unit_company, vdate, amount order by vno, guid) rn from _ic where side = 'unit') u
      on u.unit_company = c.unit_company and u.vdate = c.vdate and u.amount = c.amount and u.rn = c.rn
    on conflict do nothing;
  get diagnostics n = row_count;
  return jsonb_build_object('guid', g, 'same_day', s, 'near_auto', a, 'suggested', q + n);
end $$;
revoke all on function public.ic_auto_match(date) from public, anon;
grant execute on function public.ic_auto_match(date) to authenticated;

-- 5) summary and lists (equal-key joins)
create or replace function public.ic_summary(p_from date, p_to date)
returns table(unit_company text, cb_n integer, cb_amt numeric, unit_n integer, unit_amt numeric,
  matched_n integer, suggested_n integer, cb_open_n integer, cb_open_amt numeric, unit_open_n integer, unit_open_amt numeric, marked_n integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  with v as (select * from ic_vouchers(p_from, p_to)),
  x as (
    select v.side, v.unit_company, v.amount, coalesce(lc.status, lu.status) status from v
    left join ic_links lc on v.side = 'cb' and lc.unit_company = v.unit_company and lc.cb_guid = v.guid
    left join ic_links lu on v.side = 'unit' and lu.unit_company = v.unit_company and lu.unit_guid = v.guid)
  select x.unit_company,
    count(*) filter (where side = 'cb')::int, coalesce(sum(amount) filter (where side = 'cb'), 0),
    count(*) filter (where side = 'unit')::int, coalesce(sum(amount) filter (where side = 'unit'), 0),
    count(*) filter (where side = 'cb' and status in ('auto', 'linked', 'grouped'))::int,
    count(*) filter (where side = 'cb' and status = 'suggested')::int,
    count(*) filter (where side = 'cb' and status is null)::int, coalesce(sum(amount) filter (where side = 'cb' and status is null), 0),
    count(*) filter (where side = 'unit' and status is null)::int, coalesce(sum(amount) filter (where side = 'unit' and status is null), 0),
    count(*) filter (where status in ('missing_unit', 'missing_cb', 'ignored'))::int
  from x group by x.unit_company order by 2 desc;
end $$;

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
  left join ic_links lc on v.side = 'cb' and lc.unit_company = v.unit_company and lc.cb_guid = v.guid
  left join ic_links lu on v.side = 'unit' and lu.unit_company = v.unit_company and lu.unit_guid = v.guid
  cross join lateral (select coalesce(lc.status, lu.status) status, coalesce(lc.unit_guid, lu.unit_guid) unit_guid,
    coalesce(lc.cb_guid, lu.cb_guid) cb_guid, coalesce(lc.note, lu.note) note, coalesce(lc.by_name, lu.by_name) by_name) l
  where v.unit_company = p_company and (l.status is null or l.status not in ('auto', 'linked', 'grouped'))
  order by v.vdate, v.amount desc, v.side
  limit 2000;
end $$;

-- p_mode: 'open' (not matched: open, suggested, marked) or 'all' (also matched, with pair / group)
create or replace function public.ic_list(p_company text, p_from date, p_to date, p_mode text default 'open')
returns table(side text, guid text, vdate date, vtype text, vno text, amount numeric, narration text, ledgers text, party text,
  status text, method text, pair_guid text, grp uuid, note text, by_name text, at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin only' using errcode = '42501'; end if;
  return query
  select v.side, v.guid, v.vdate, v.vtype, v.vno, v.amount, v.narration, v.ledgers, v.party,
    l.status, l.method, case when v.side = 'cb' then l.unit_guid else l.cb_guid end, l.grp, l.note, l.by_name, l.at
  from ic_vouchers(p_from, p_to) v
  left join ic_links lc on v.side = 'cb' and lc.unit_company = v.unit_company and lc.cb_guid = v.guid
  left join ic_links lu on v.side = 'unit' and lu.unit_company = v.unit_company and lu.unit_guid = v.guid
  cross join lateral (select coalesce(lc.status, lu.status) status, coalesce(lc.method, lu.method) method,
    coalesce(lc.unit_guid, lu.unit_guid) unit_guid, coalesce(lc.cb_guid, lu.cb_guid) cb_guid, coalesce(lc.grp, lu.grp) grp,
    coalesce(lc.note, lu.note) note, coalesce(lc.by_name, lu.by_name) by_name, coalesce(lc.at, lu.at) at) l
  where v.unit_company = p_company
    and (p_mode = 'all' or l.status is null or l.status not in ('auto', 'linked', 'grouped'))
  order by v.vdate, v.amount desc, v.side
  limit 6000;
end $$;
revoke all on function public.ic_list(text, date, date, text) from public, anon;
grant execute on function public.ic_list(text, date, date, text) to authenticated;

-- 6) manual changes. Any change to a voucher of a group reopens the whole group.
create or replace function public.ic_set(p_action text, p_company text, p_cb_guid text, p_unit_guid text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare who text := (select name from profiles where id = auth.uid()); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if p_cb_guid is not null and not exists (select 1 from tally_vouchers where company = 'Nabiad-Cash & Bank' and guid = p_cb_guid
      and counter_company = p_company) then raise exception 'ic_unknown_voucher'; end if;
  if p_unit_guid is not null and not exists (select 1 from tally_vouchers where company = p_company and guid = p_unit_guid
      and counter_company = 'Nabiad-Cash & Bank') then raise exception 'ic_unknown_voucher'; end if;
  delete from ic_links where grp in (select l.grp from ic_links l where l.unit_company = p_company and l.grp is not null
    and ((p_cb_guid is not null and l.cb_guid = p_cb_guid) or (p_unit_guid is not null and l.unit_guid = p_unit_guid)));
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

-- several vouchers on one or both sides as one match; a difference of 1 Taka or more needs a note
create or replace function public.ic_link_group(p_company text, p_cb text[], p_unit text[], p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare who text := (select name from profiles where id = auth.uid()); n text := nullif(btrim(coalesce(p_note, '')), '');
  cb text[]; un text[]; a numeric; b numeric; ka integer; kb integer; g uuid := gen_random_uuid();
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  select array_agg(distinct x) into cb from unnest(p_cb) x where nullif(btrim(x), '') is not null;
  select array_agg(distinct x) into un from unnest(p_unit) x where nullif(btrim(x), '') is not null;
  if coalesce(cardinality(cb), 0) = 0 or coalesce(cardinality(un), 0) = 0 then raise exception 'ic_need_both'; end if;
  if cardinality(cb) + cardinality(un) > 80 then raise exception 'ic_group_too_big'; end if;
  select count(*), coalesce(sum(amount), 0) into ka, a from tally_vouchers
    where company = 'Nabiad-Cash & Bank' and guid = any(cb) and counter_company = p_company and not deleted and not cancelled;
  select count(*), coalesce(sum(amount), 0) into kb, b from tally_vouchers
    where company = p_company and guid = any(un) and counter_company = 'Nabiad-Cash & Bank' and not deleted and not cancelled;
  if ka <> cardinality(cb) or kb <> cardinality(un) then raise exception 'ic_unknown_voucher'; end if;
  if abs(a - b) >= 1 and n is null then raise exception 'ic_group_diff_note'; end if;
  delete from ic_links where grp in (select l.grp from ic_links l where l.unit_company = p_company and l.grp is not null
    and (l.cb_guid = any(cb) or l.unit_guid = any(un)));
  delete from ic_links where unit_company = p_company and (cb_guid = any(cb) or unit_guid = any(un));
  if cardinality(cb) = 1 and cardinality(un) = 1 then
    insert into ic_links(unit_company, cb_guid, unit_guid, status, method, note, by_name)
      values (p_company, cb[1], un[1], 'linked', 'link', n, who);
    g := null;
  else
    insert into ic_links(unit_company, cb_guid, unit_guid, status, method, note, by_name, grp)
      select p_company, x, null, 'grouped', 'group', n, who, g from unnest(cb) x
      union all
      select p_company, null, x, 'grouped', 'group', n, who, g from unnest(un) x;
  end if;
  insert into audit_log(user_name, tbl, action, row_key, new)
    values (who, 'ic_links', 'group', concat_ws(' · ', p_company, cardinality(cb) || ' C&B', cardinality(un) || ' unit'),
      jsonb_build_object('cb', cb, 'unit', un, 'cb_amt', a, 'unit_amt', b, 'note', n));
  return jsonb_build_object('grp', g, 'cb_amt', a, 'unit_amt', b, 'diff', a - b);
end $$;
revoke all on function public.ic_link_group(text, text[], text[], text) from public, anon;
grant execute on function public.ic_link_group(text, text[], text[], text) to authenticated;

create or replace function public.ic_confirm_all(p_company text, p_from date, p_to date)
returns integer language plpgsql security definer set search_path = public as $$
declare who text := (select name from profiles where id = auth.uid()); n integer;
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  update ic_links l set status = 'linked', method = 'confirm', by_name = who, at = now()
    where l.unit_company = p_company and l.status = 'suggested'
      and exists (select 1 from tally_vouchers v where v.company = 'Nabiad-Cash & Bank' and v.guid = l.cb_guid and v.vdate between p_from and p_to);
  get diagnostics n = row_count;
  if n > 0 then
    insert into audit_log(user_name, tbl, action, row_key, new)
      values (who, 'ic_links', 'confirm_all', concat_ws(' · ', p_company, p_from, p_to), jsonb_build_object('pairs', n));
  end if;
  return n;
end $$;
revoke all on function public.ic_confirm_all(text, date, date) from public, anon;
grant execute on function public.ic_confirm_all(text, date, date) to authenticated;

-- 7) one-time re-match with the new rules (Admin-made links and marks are kept)
delete from public.ic_links where status = 'suggested' or (status = 'auto' and method = 'date+amount');
select public.ic_auto_match(date '2026-01-01');

commit;
