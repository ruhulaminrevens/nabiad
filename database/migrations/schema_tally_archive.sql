-- Tally history archive: every voucher from before the live start date, kept small. NOT applied yet.
-- Apply only after the owner's explicit "yes" and select make_backup('manual');
--
-- What it is
--   * Separate tables (tally_arc_*). The live tables (tally_vouchers, tally_ledgers, tally_ledger_month) are not touched, so
--     no balance, opening, report or background job of today changes.
--   * Same content as tally_vouchers, about a third of the space: company, ledger, voucher type and GUID prefix are kept once
--     and used by number; a two-line voucher (about nine in ten) is one amount and two ledger numbers.
--   * One "source" = one Tally company file that holds older years of one app company. A company split in Tally has its older
--     years in another file, often under another name; that file's name is the source, the app company stays the same.
--   * Written only by the Bridge login through tally_arc_begin() and tally_arc_put(). Reading the same days again replaces
--     them, so a repeated or interrupted load never doubles anything.
--   * Stops itself: no voucher on or after the company's first live voucher, no two sources of one company over the same days,
--     and nothing more once the database is over tally_arc_limit() (Supabase Free counts 500 MB for the whole organisation).
--   * Not in the three app backup lists: it can be read from Tally again, like the live mirror.
-- Amounts: negative = debit, as in tally_vouchers. Stored in paisa (bigint).
--
-- Check after applying:   select public.tally_arc_status();   -- as Admin or Boss: {"sources": [], ...}
-- Rollback: drop table public.tally_arc_vouchers, public.tally_arc_days, public.tally_arc_ledgers, public.tally_arc_prefixes,
--   public.tally_arc_types, public.tally_arc_sources cascade; and drop the functions public.tally_arc_*.
--   select cron.unschedule('tally_arc_live_refresh'); delete from public.tally_snapshot where key = 'arc_live';
begin;

create table if not exists public.tally_arc_sources (
  id smallint generated always as identity primary key,
  company text not null,               -- the app's name of the company
  source text not null,                -- the company name in Tally the years are read from
  d_from date not null, d_to date not null,
  created_at timestamptz not null default now(),
  unique (company, source), check (d_from <= d_to));
create table if not exists public.tally_arc_prefixes (   -- first 36 characters of the GUID; a GUID of another form is kept whole
  id integer generated always as identity primary key,
  src smallint not null references public.tally_arc_sources(id) on delete cascade,
  prefix text not null, unique (src, prefix));
create table if not exists public.tally_arc_types (      -- voucher types and counter companies
  id smallint generated always as identity primary key, name text not null unique, is_type boolean not null default false);
create table if not exists public.tally_arc_ledgers (
  id integer generated always as identity primary key,
  src smallint not null references public.tally_arc_sources(id) on delete cascade,
  name text not null, parent text,
  opening numeric,                     -- opening on the first day of that Tally file, negative = debit; null = not in its ledger list
  closing numeric,                     -- Tally's own closing on the source's last day; null = zero there, or not read (see tally_arc_check)
  unique (src, name));
create table if not exists public.tally_arc_vouchers (   -- widest columns first: no padding
  a1 bigint,                           -- amount of the first line; the second line is its opposite
  amt bigint,                          -- voucher amount, only when it is not abs(a1)
  vdate date not null,
  pfx integer not null references public.tally_arc_prefixes(id) on delete cascade,
  gid integer not null,                -- last 8 hex digits of the GUID
  alter_id integer,
  l1 integer, l2 integer,
  src smallint not null references public.tally_arc_sources(id) on delete cascade,
  vt smallint, cc smallint,
  cancelled boolean not null default false,
  vno text, narration text,
  more jsonb,                          -- any other voucher: [[ledger id, amount in taka], ...] in Tally's order
  primary key (pfx, gid));
create index if not exists tally_arc_v_date on public.tally_arc_vouchers (src, vdate);
create index if not exists tally_arc_v_l1 on public.tally_arc_vouchers (l1);
create index if not exists tally_arc_v_l2 on public.tally_arc_vouchers (l2);
create index if not exists tally_arc_v_more on public.tally_arc_vouchers (src) where more is not null;
create table if not exists public.tally_arc_days (       -- which days were read, per month (bit 1 = the 1st), and what came
  src smallint not null references public.tally_arc_sources(id) on delete cascade,
  m date not null, days integer not null default 0,
  vouchers integer not null default 0, debit numeric not null default 0,
  loaded_at timestamptz not null default now(), primary key (src, m));

do $$ declare t text; begin   -- nobody reads or writes the tables directly; only the functions below
  foreach t in array array['sources','prefixes','types','ledgers','vouchers','days'] loop
    execute format('alter table public.tally_arc_%s enable row level security', t);
    execute format('revoke all on public.tally_arc_%s from anon, authenticated', t);
  end loop;
end $$;

-- Largest size of this database the archive may grow it to, in bytes.
create or replace function public.tally_arc_limit() returns bigint language sql immutable as $$ select 430000000::bigint $$;

-- The lines of one voucher as the live table holds them: [{ledger, amount}]
create or replace function public.tally_arc_entries(v public.tally_arc_vouchers) returns jsonb
language sql stable set search_path = public as $$
  select case
    when v.more is not null then coalesce((select jsonb_agg(jsonb_build_object('ledger', l.name, 'amount', x->1) order by o)
                                    from jsonb_array_elements(v.more) with ordinality e(x, o) join tally_arc_ledgers l on l.id = (x->>0)::int), '[]'::jsonb)
    else jsonb_build_array(
      jsonb_build_object('ledger', (select name from tally_arc_ledgers where id = v.l1), 'amount', trim_scale(v.a1 / 100.0)),
      jsonb_build_object('ledger', (select name from tally_arc_ledgers where id = v.l2), 'amount', trim_scale(-v.a1 / 100.0))) end
$$;

create or replace function public.tally_arc_guid(p_pfx integer, p_gid integer) returns text
language sql stable set search_path = public as $$
  select case when length(prefix) = 36 then prefix || '-' || lpad(to_hex(p_gid), 8, '0') else prefix end from tally_arc_prefixes where id = p_pfx
$$;

-- One row per ledger line that counts in the accounts
create or replace view public.tally_arc_lines as
  select v.src, v.vdate, z.ledger, z.amount
    from public.tally_arc_vouchers v join public.tally_arc_types t on t.id = v.vt
    cross join lateral (
      select v.l1 as ledger, v.a1 / 100.0 as amount where v.more is null
      union all select v.l2, -v.a1 / 100.0 where v.more is null
      union all select (x->>0)::int, (x->>1)::numeric from jsonb_array_elements(v.more) x) z
   where not v.cancelled and not public.tally_bi_non_accounting(t.name);
revoke all on public.tally_arc_lines from public, anon, authenticated;

create or replace function public.tally_arc_room() returns void language plpgsql stable set search_path = public as $$
begin
  if pg_database_size(current_database()) > tally_arc_limit() then
    raise exception 'archive stopped: the database is % MB, the limit for the archive is % MB',
      pg_database_size(current_database()) / 1000000, tally_arc_limit() / 1000000 using errcode = '53100';
  end if;
end $$;

-- Bridge: register one Tally file and its ledger list. {company, source, from, to, ledgers: [{name, parent, opening, closing}]}
create or replace function public.tally_arc_begin(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c text := p->>'company'; s text := p->>'source'; f date := (p->>'from')::date; t date := (p->>'to')::date;
  live date; sid smallint;
begin
  if not is_tally_bridge() then raise exception 'bridge only' using errcode = '42501'; end if;
  if c is null or s is null or f is null or t is null or f > t then raise exception 'company, source, from and to are required' using errcode = '22023'; end if;
  perform tally_arc_room();
  perform pg_advisory_xact_lock(hashtext('tally_arc'));
  select min(vdate) into live from tally_vouchers where company = c and not deleted;
  if live is null then raise exception 'company % is not in the app', c using errcode = '22023'; end if;
  if t >= live then raise exception 'the archive of % must end before % (first voucher in the live data)', c, live using errcode = '22023'; end if;
  if exists (select 1 from tally_arc_sources where company = c and source <> s and d_from <= t and d_to >= f) then
    raise exception 'another Tally file of % already covers some of these days', c using errcode = '22023';
  end if;
  select id into sid from tally_arc_sources where company = c and source = s;
  if sid is null then
    insert into tally_arc_sources (company, source, d_from, d_to) values (c, s, f, t) returning id into sid;
  else
    if exists (select 1 from tally_arc_vouchers where src = sid and (vdate < f or vdate > t)) then
      raise exception 'the period of % is shorter than what is already loaded', s using errcode = '22023';
    end if;
    update tally_arc_sources set d_from = f, d_to = t where id = sid and (d_from, d_to) is distinct from (f, t);
    -- empty days that are now outside the period no longer count as read
    update tally_arc_days d set days = d.days & coalesce((select bit_or(1 << (extract(day from g)::int - 1))
        from generate_series(greatest(f, d.m), least(t, (d.m + interval '1 month')::date - 1), interval '1 day') g), 0)
      where d.src = sid and (d.m < f or d.m + interval '1 month' > t + 1);
  end if;
  insert into tally_arc_ledgers as a (src, name, parent, opening, closing)
  select sid, x->>'name', nullif(x->>'parent', ''), (x->>'opening')::numeric, (x->>'closing')::numeric
    from (select distinct on (e->>'name') e as x from jsonb_array_elements(coalesce(p->'ledgers', '[]'::jsonb)) e where e->>'name' is not null order by e->>'name') q
  on conflict (src, name) do update set parent = excluded.parent, opening = excluded.opening, closing = excluded.closing
    where (a.parent, a.opening, a.closing) is distinct from (excluded.parent, excluded.opening, excluded.closing);
  return jsonb_build_object('src', sid, 'months', coalesce((select jsonb_object_agg(m, days) from tally_arc_days where src = sid), '{}'::jsonb));
end $$;

-- Bridge: all vouchers of the days from..to of one source, in the form of tally_vouchers rows. Replaces those days.
-- {company, source, from, to, rows: [...], want: {voucher type: [count, debit]}, force: true only when a person has looked}
-- Compares what is stored now with `want`, and saves nothing (and marks no day as read) when it differs.
create or replace function public.tally_arc_put(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s record; f date := (p->>'from')::date; t date := (p->>'to')::date;
  had int; gone int; n int; res jsonb;
begin
  if not is_tally_bridge() then raise exception 'bridge only' using errcode = '42501'; end if;
  perform tally_arc_room();
  perform pg_advisory_xact_lock(hashtext('tally_arc'));
  select * into s from tally_arc_sources where company = p->>'company' and source = p->>'source';
  if s.id is null then raise exception 'source not registered' using errcode = '22023'; end if;
  if f is null or t is null or f > t or f < s.d_from or t > s.d_to then raise exception 'days outside the period of this source' using errcode = '22023'; end if;

  create temp table if not exists arc_in (guid text, pfx int, gid int, vdate date, vtype text, vno text, narration text, amount numeric,
    entries jsonb, counter_company text, alter_id int, cancelled boolean) on commit drop;
  truncate arc_in;
  insert into arc_in (guid, vdate, vtype, vno, narration, amount, entries, counter_company, alter_id, cancelled)
  select r->>'guid', (r->>'vdate')::date, coalesce(r->>'vtype', ''), r->>'vno', r->>'narration', coalesce((r->>'amount')::numeric, 0),
         coalesce(r->'entries', '[]'::jsonb), r->>'counter_company', (r->>'alter_id')::int, coalesce((r->>'cancelled')::boolean, false)
    from jsonb_array_elements(coalesce(p->'rows', '[]'::jsonb)) r;
  if exists (select 1 from arc_in where guid is null or vdate is null or vdate < f or vdate > t) then raise exception 'a voucher is outside the days sent' using errcode = '22023'; end if;
  if (select count(*) <> count(distinct guid) from arc_in) then raise exception 'the same voucher twice in one upload' using errcode = '22023'; end if;
  if exists (select 1 from arc_in where amount <> round(amount, 2)) then raise exception 'voucher amount with more than two decimals' using errcode = '22023'; end if;

  -- numbers for the names
  insert into tally_arc_types (name) select distinct x from arc_in cross join lateral (values (vtype), (counter_company)) z(x) where x is not null
    and not exists (select 1 from tally_arc_types y where y.name = x) on conflict do nothing;
  update tally_arc_types set is_type = true where not is_type and name in (select vtype from arc_in);
  insert into tally_arc_ledgers (src, name) select distinct s.id, e->>'ledger' from arc_in, jsonb_array_elements(entries) e
    where not exists (select 1 from tally_arc_ledgers y where y.src = s.id and y.name = e->>'ledger') on conflict do nothing;
  insert into tally_arc_prefixes (src, prefix)
  select distinct s.id, case when guid ~ '^.{36}-[0-9a-f]{8}$' then left(guid, 36) else guid end from arc_in on conflict do nothing;
  update arc_in i set pfx = x.id, gid = case when i.guid ~ '^.{36}-[0-9a-f]{8}$' then ('x' || right(i.guid, 8))::bit(32)::int else 0 end
    from tally_arc_prefixes x where x.src = s.id and x.prefix = case when i.guid ~ '^.{36}-[0-9a-f]{8}$' then left(i.guid, 36) else i.guid end;

  -- vouchers no longer in Tally on these days (a Tally that answers "nothing" must not empty the archive)
  select count(*) into had from tally_arc_vouchers where src = s.id and vdate between f and t;
  select count(*) into gone from tally_arc_vouchers a where src = s.id and vdate between f and t and not exists (select 1 from arc_in i where i.pfx = a.pfx and i.gid = a.gid);
  if gone > greatest(2, had / 5) and not coalesce((p->>'force')::boolean, false) then
    raise exception '% of % stored vouchers are missing from Tally for these days; nothing changed', gone, had using errcode = '22023';
  end if;
  delete from tally_arc_vouchers a where src = s.id and vdate between f and t and not exists (select 1 from arc_in i where i.pfx = a.pfx and i.gid = a.gid);

  insert into tally_arc_vouchers as a (a1, amt, vdate, pfx, gid, alter_id, l1, l2, src, vt, cc, cancelled, vno, narration, more)
  select case when k.pair then (k.x1 * 100)::bigint end,
         case when not k.pair or i.amount <> abs(k.x1) then (i.amount * 100)::bigint end,
         i.vdate, i.pfx, i.gid, i.alter_id,
         case when k.pair then (select id from tally_arc_ledgers where src = s.id and name = i.entries->0->>'ledger') end,
         case when k.pair then (select id from tally_arc_ledgers where src = s.id and name = i.entries->1->>'ledger') end,
         s.id, (select id from tally_arc_types where name = i.vtype), (select id from tally_arc_types where name = i.counter_company), i.cancelled, i.vno, i.narration,
         case when not k.pair then coalesce((select jsonb_agg(jsonb_build_array(l.id, e->'amount') order by o)
              from jsonb_array_elements(i.entries) with ordinality q(e, o) join tally_arc_ledgers l on l.src = s.id and l.name = e->>'ledger'), '[]'::jsonb) end
    from arc_in i cross join lateral (
      select (i.entries->0->>'amount')::numeric as x1,
             coalesce(jsonb_array_length(i.entries) = 2 and (i.entries->0->>'amount')::numeric = -(i.entries->1->>'amount')::numeric
                      and (i.entries->0->>'amount')::numeric = round((i.entries->0->>'amount')::numeric, 2), false) as pair) k
  on conflict (pfx, gid) do update set a1 = excluded.a1, amt = excluded.amt, vdate = excluded.vdate, alter_id = excluded.alter_id, l1 = excluded.l1, l2 = excluded.l2,
    vt = excluded.vt, cc = excluded.cc, cancelled = excluded.cancelled, vno = excluded.vno, narration = excluded.narration, more = excluded.more
    where (a.a1, a.amt, a.vdate, a.alter_id, a.l1, a.l2, a.vt, a.cc, a.cancelled, a.vno, a.narration, a.more)
      is distinct from (excluded.a1, excluded.amt, excluded.vdate, excluded.alter_id, excluded.l1, excluded.l2, excluded.vt, excluded.cc, excluded.cancelled, excluded.vno, excluded.narration, excluded.more);
  get diagnostics n = row_count;

  insert into tally_arc_days as d (src, m, days)
  select s.id, date_trunc('month', g)::date, bit_or(1 << (extract(day from g)::int - 1)) from generate_series(f, t, interval '1 day') g group by 2
  on conflict (src, m) do update set days = d.days | excluded.days;
  update tally_arc_days d set loaded_at = now(), vouchers = x.n, debit = x.debit
    from (select b.m, count(a.gid) as n, coalesce(sum(coalesce(a.amt, abs(a.a1))), 0) / 100.0 as debit
            from (select date_trunc('month', g)::date as m from generate_series(date_trunc('month', f), t, interval '1 month') g) b
            left join tally_arc_vouchers a on a.src = s.id and a.vdate >= b.m and a.vdate < b.m + interval '1 month' group by b.m) x
   where d.src = s.id and d.m = x.m;
  select jsonb_build_object('stored', count(*), 'debit', coalesce(sum(coalesce(amt, abs(a1))), 0) / 100.0, 'written', n, 'removed', gone,
                                    'db_mb', pg_database_size(current_database()) / 1000000,
                                    'types', coalesce((select jsonb_object_agg(y.name, jsonb_build_array(y.n, y.debit)) from (
                                        select t.name, count(*) as n, sum(coalesce(v.amt, abs(v.a1))) / 100.0 as debit from tally_arc_vouchers v join tally_arc_types t on t.id = v.vt
                                         where v.src = s.id and v.vdate between (p->>'from')::date and (p->>'to')::date group by t.name) y), '{}'::jsonb))
    into res from tally_arc_vouchers where src = s.id and vdate between f and t;
  if p ? 'want' and p->'want' is distinct from res->'types' then
    raise exception 'count or debit differs from Tally for % to %; nothing saved. Read: %, stored: %', f, t, p->'want', res->'types' using errcode = '22023';
  end if;
  return res;
end $$;

-- Closing of every ledger on a source's last day (opening of the Tally file + all its vouchers) against the closing Tally itself
-- gives for that day. An opening in the live ledger list cannot be used for this: Tally gives it for the first day of the books,
-- not for the first day the app holds. Income and expense ledgers start each year at zero in Tally, so they are counted apart (pl).
-- complete = every day is read; checked = Tally's closings were read. Only then do the differences mean something.
create or replace function public.tally_arc_check(p_company text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' and not is_tally_bridge() then raise exception 'admin or boss only' using errcode = '42501'; end if;
  return (
    with recursive s as (
      select a.id, a.source, a.d_from, a.d_to,
             (select coalesce(sum(bit_count(d.days::bit(32))), 0) from tally_arc_days d where d.src = a.id) = a.d_to - a.d_from + 1 as complete,
             exists (select 1 from tally_arc_ledgers l where l.src = a.id and l.closing is not null) as checked
        from tally_arc_sources a where a.company = p_company),
    pl(name) as (
      select unnest(array['Sales Accounts', 'Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Direct Incomes', 'Indirect Incomes'])
      union select g.name from tally_groups g join pl on g.parent = pl.name where g.company = p_company),
    mv as (select src, ledger, sum(amount) as mv from tally_arc_lines where src in (select id from s where complete and checked) group by 1, 2),
    j as (select l.src, l.name, coalesce(l.opening, 0) + coalesce(mv.mv, 0) as closing, coalesce(l.closing, 0) as tally,
                 coalesce(l.parent, '') in (select name from pl) as pl
            from tally_arc_ledgers l left join mv on mv.src = l.src and mv.ledger = l.id where l.src in (select id from s where complete and checked)),
    d as (select *, row_number() over (partition by src order by abs(closing - tally) desc, name) as rn from j where not pl and round(closing - tally, 2) <> 0)
    select coalesce(jsonb_agg(jsonb_build_object('source', s.source, 'from', s.d_from, 'to', s.d_to, 'complete', s.complete, 'checked', s.checked,
        'ledgers', (select count(*) from j where j.src = s.id and not pl), 'different', (select count(*) from d where d.src = s.id),
        'difference', (select coalesce(sum(abs(closing - tally)), 0) from d where d.src = s.id), 'pl_ledgers', (select count(*) from j where j.src = s.id and pl),
        'rows', (select coalesce(jsonb_agg(jsonb_build_object('ledger', name, 'closing', closing, 'tally', tally) order by rn), '[]'::jsonb) from d where d.src = s.id and rn <= 200)
      ) order by s.d_from), '[]'::jsonb) from s);
end $$;

-- One company, one year, per voucher type: to compare with Tally's own Statistics
create or replace function public.tally_arc_year(p_company text, p_year int) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin or boss only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('vtype', q.name, 'n', q.n, 'cancelled', q.c, 'debit', q.debit) order by q.n desc, q.name), '[]'::jsonb) from (
    select t.name, count(*) as n, count(*) filter (where v.cancelled) as c, sum(coalesce(v.amt, abs(v.a1))) / 100.0 as debit
      from tally_arc_vouchers v join tally_arc_types t on t.id = v.vt
     where v.src in (select id from tally_arc_sources where company = p_company) and v.vdate between make_date(p_year, 1, 1) and make_date(p_year, 12, 31) group by t.name) q);
end $$;

-- Vouchers per company and year in the live table, for the same list. Reading them takes seconds, so they are kept and renewed once a night.
create or replace function public.tally_arc_live_refresh() returns void language sql security definer set search_path = public as $$
  insert into tally_snapshot (key, data, refreshed_at)
  select 'arc_live', coalesce(jsonb_object_agg(company, y), '{}'::jsonb), now() from (
    select company, jsonb_object_agg(yr, n) as y from (
      select company, extract(year from vdate)::int as yr, count(*) as n from tally_vouchers where not deleted group by 1, 2) a group by company) b
  on conflict (key) do update set data = excluded.data, refreshed_at = excluded.refreshed_at;
$$;

-- Admin list: per company and year what has come in
create or replace function public.tally_arc_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' and not is_tally_bridge() then raise exception 'admin or boss only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'db_mb', pg_database_size(current_database()) / 1000000, 'limit_mb', tally_arc_limit() / 1000000,
    'types', (select coalesce(jsonb_agg(name order by name), '[]'::jsonb) from tally_arc_types where is_type),
    'live', coalesce((select data from tally_snapshot where key = 'arc_live'), '{}'::jsonb),
    'archive_mb', round(pg_total_relation_size('public.tally_arc_vouchers') / 1000000.0, 1),
    'sources', (select coalesce(jsonb_agg(jsonb_build_object('company', s.company, 'source', s.source, 'from', s.d_from, 'to', s.d_to, 'years', y.years) order by s.company, s.d_from), '[]'::jsonb)
      from tally_arc_sources s cross join lateral (
        select coalesce(jsonb_agg(jsonb_build_object('year', yr, 'days', days, 'days_read', got, 'vouchers', n, 'debit', debit, 'loaded_at', at) order by yr), '[]'::jsonb) as years
          from (select g.yr, least(s.d_to, make_date(g.yr, 12, 31)) - greatest(s.d_from, make_date(g.yr, 1, 1)) + 1 as days,
                       coalesce(sum(bit_count(d.days::bit(32))), 0) as got, coalesce(sum(d.vouchers), 0) as n, coalesce(sum(d.debit), 0) as debit, max(d.loaded_at) as at
                  from generate_series(extract(year from s.d_from)::int, extract(year from s.d_to)::int) g(yr)
                  left join tally_arc_days d on d.src = s.id and d.m >= make_date(g.yr, 1, 1) and d.m <= make_date(g.yr, 12, 31) group by g.yr) q) y));
end $$;

-- Same answer as tally_voucher_search(), from the archive. A number finds that exact amount.
create or replace function public.tally_arc_search(
  p_q text default null, p_company text default null, p_vtype text default null, p_from date default null, p_to date default null,
  p_include_cancelled boolean default true, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  q text := nullif(btrim(coalesce(p_q, '')), ''); pat text; led int[]; paisa bigint;
  lim int := least(greatest(coalesce(p_limit, 50), 1), 200); off int := greatest(coalesce(p_offset, 0), 0);
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if q is not null then
    pat := '%' || replace(replace(replace(left(q, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
    led := array(select id from tally_arc_ledgers where name ilike pat);
    if replace(q, ',', '') ~ '^[0-9]{1,13}(\.[0-9]{1,2})?$' then paisa := (replace(q, ',', '')::numeric * 100)::bigint; end if;
  end if;
  return (
    with s as materialized (   -- days that are in the live table by now are listed from there
      select a.id, a.company, coalesce((select min(vdate) from tally_vouchers l where l.company = a.company and not l.deleted), 'infinity') as live from tally_arc_sources a),
    f as materialized (
      select v.pfx, v.gid, v.vdate, s.company from tally_arc_vouchers v join s on s.id = v.src and v.vdate < s.live
       where (p_company is null or s.company = p_company) and (p_vtype is null or v.vt = (select id from tally_arc_types where name = p_vtype))
         and (p_from is null or v.vdate >= p_from) and (p_to is null or v.vdate <= p_to) and (p_include_cancelled or not v.cancelled)
         and (pat is null or v.vno ilike pat or v.narration ilike pat or v.l1 = any(led) or v.l2 = any(led) or coalesce(v.amt, abs(v.a1)) = paisa
              or (v.more is not null and exists (select 1 from jsonb_array_elements(v.more) x where (x->>0)::int = any(led))))),
    page as (select * from f order by vdate desc, company, pfx, gid limit lim offset off)
    select jsonb_build_object('total', (select count(*) from f), 'limit', lim, 'offset', off,
      'rows', coalesce((select jsonb_agg(jsonb_build_object('company', page.company, 'guid', tally_arc_guid(v.pfx, v.gid), 'vdate', v.vdate,
          'vtype', (select name from tally_arc_types where id = v.vt), 'vno', v.vno, 'narration', v.narration, 'amount', coalesce(v.amt, abs(v.a1)) / 100.0,
          'entries', tally_arc_entries(v), 'counter_company', (select name from tally_arc_types where id = v.cc), 'cancelled', v.cancelled)
          order by page.vdate desc, page.company, page.pfx, page.gid) from page join tally_arc_vouchers v using (pfx, gid)), '[]'::jsonb)));
end $$;

-- Same answer as tally_ledger_book(), from the archive. Opening = opening of the Tally file that holds the first day + entries before it.
create or replace function public.tally_arc_book(p_company text, p_ledger text, p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare ids int[]; first_src smallint; op numeric;
begin
  if my_role() is distinct from 'admin' and my_role() is distinct from 'boss' then raise exception 'admin or boss only' using errcode = '42501'; end if;
  if p_company is null or p_ledger is null or p_from is null or p_to is null or p_from > p_to or p_to - p_from > 1900 then
    raise exception 'company, ledger and a period of at most 1900 days are required' using errcode = '22023';
  end if;
  ids := array(select l.id from tally_arc_ledgers l join tally_arc_sources s on s.id = l.src where s.company = p_company and l.name = p_ledger);
  select id into first_src from tally_arc_sources where company = p_company and d_to >= p_from order by d_from limit 1;
  select coalesce((select opening from tally_arc_ledgers where src = first_src and name = p_ledger), 0)
       + coalesce((select sum(amount) from tally_arc_lines where src = first_src and vdate < p_from and ledger = any(ids)), 0) into op;
  return (
    with m as (
      select v.pfx, v.gid, v.vdate, (select name from tally_arc_types where id = v.vt) as vtype, v.vno, v.narration, z.amt,
             (select string_agg(distinct x->>'ledger', ' · ') from jsonb_array_elements(tally_arc_entries(v)) x where x->>'ledger' is distinct from p_ledger) as other
        from tally_arc_vouchers v cross join lateral (
          select v.a1 / 100.0 as amt where v.l1 = any(ids) union all select -v.a1 / 100.0 where v.l2 = any(ids)
          union all select (x->>1)::numeric from jsonb_array_elements(v.more) x where (x->>0)::int = any(ids)) z
       where v.vdate between p_from and p_to and not v.cancelled and not tally_bi_non_accounting((select name from tally_arc_types where id = v.vt))
         and (v.l1 = any(ids) or v.l2 = any(ids) or (v.more is not null and v.src in (select id from tally_arc_sources where company = p_company)))),
    tot as (select count(*) as n, coalesce(sum(greatest(-amt, 0)), 0) as dr, coalesce(sum(greatest(amt, 0)), 0) as cr from m),
    pg as (select * from m order by vdate, vno, pfx, gid limit 3000)
    select jsonb_build_object('company', p_company, 'ledger', p_ledger, 'from', p_from, 'to', p_to,
      'parent', (select parent from tally_arc_ledgers where src = first_src and name = p_ledger),
      'opening', round(op, 2), 'dr', round(tot.dr, 2), 'cr', round(tot.cr, 2), 'n', tot.n, 'closing', round(op + tot.cr - tot.dr, 2), 'truncated', tot.n > 3000,
      'rows', coalesce((select jsonb_agg(to_jsonb(pg) - 'pfx' - 'gid' order by pg.vdate, pg.vno, pg.pfx, pg.gid) from pg), '[]'::jsonb)) from tot);
end $$;

do $$ declare f text; begin
  foreach f in array array['tally_arc_limit()', 'tally_arc_entries(public.tally_arc_vouchers)', 'tally_arc_guid(integer, integer)', 'tally_arc_room()', 'tally_arc_live_refresh()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['tally_arc_begin(jsonb)', 'tally_arc_put(jsonb)', 'tally_arc_check(text)', 'tally_arc_status()', 'tally_arc_year(text, integer)',
      'tally_arc_search(text, text, text, date, date, boolean, integer, integer)', 'tally_arc_book(text, text, date, date)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;

select public.tally_arc_live_refresh();
do $$ begin   -- 02:40 in Dhaka
  if to_regclass('cron.job') is null then return; end if;   -- test databases
  if exists (select 1 from cron.job where jobname = 'tally_arc_live_refresh') then perform cron.unschedule('tally_arc_live_refresh'); end if;
  perform cron.schedule('tally_arc_live_refresh', '40 20 * * *', 'select public.tally_arc_live_refresh()');
end $$;

commit;
