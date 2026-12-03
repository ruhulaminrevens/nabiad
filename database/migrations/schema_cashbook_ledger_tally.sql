-- Cash Book ledger list from Tally + inter-company ledger map (migration order 43).
-- Apply after schema_cashbank_reconcile.sql (order 41).
--
-- Owner request (2026-12-03):
-- 1. The Cash Book "Particulars" list offers only ledgers that were used with the Cash ledger in
--    "Nabiad-Cash & Bank" Receipt/Payment vouchers from 01.01.2026 (in_tally = true), plus ledgers
--    the Admin adds by hand (origin = 'admin'). Older names (origin = 'old') that Tally never used with Cash are
--    switched off (active = false), never deleted; the Admin can switch any of them on again.
-- 2. Only the Admin adds a ledger (insert policy); Admin and staff may still edit groups / status
--    as before (update policy unchanged).
-- 3. Inter-company ledgers (Niramoy, ChawkBazar, Savar Coil ...): ic_hint is the unit company the
--    Bridge marked on that ledger's Cash & Bank vouchers (counter_company); the Admin maps the
--    ledger to the unit company and the unit's own ledger (ic_company, ic_ledger) with
--    cashbook_ledger_ic_set(). The Cash Book and the Cash Ledger page show "↔ company · ledger".
-- 4. cashbook_ledgers_tally_refresh() keeps in_tally / ic_hint current and adds new Tally ledgers;
--    the existing cash_tally_sync cron job calls it after each sync.
--
-- Backup made first: cashbook_ledgers_backup_20261203.
--
-- Rollback:
--   update public.cashbook_ledgers c set active = b.active from public.cashbook_ledgers_backup_20261203 b where b.id = c.id;
--   select cron.schedule('cash_tally_sync', '4,19,34,49 * * * *', $c$select public.cash_tally_sync_from_mirror(((now() at time zone 'Asia/Dhaka')::date - 14), (now() at time zone 'Asia/Dhaka')::date, false)$c$);
--   drop function public.cashbook_ledgers_tally_refresh(), public.cashbook_ledger_ic_set(bigint, text, text);
--   drop policy p_cbl_ins on public.cashbook_ledgers;
--   create policy p_cbl_ins on public.cashbook_ledgers for insert to authenticated with check ((select my_role()) in ('admin','staff'));
--   alter table public.cashbook_ledgers drop column in_tally, drop column origin, drop column ic_hint,
--     drop column ic_company, drop column ic_ledger, drop column ic_by, drop column ic_at;

begin;

-- 0) backup
create table if not exists public.cashbook_ledgers_backup_20261203 as table public.cashbook_ledgers;
alter table public.cashbook_ledgers_backup_20261203 enable row level security;
revoke all on public.cashbook_ledgers_backup_20261203 from public, anon, authenticated;

-- 1) columns
alter table public.cashbook_ledgers add column if not exists in_tally boolean not null default false;
do $$ begin
  -- rows that exist before this migration are 'old' until the Tally refresh marks them 'tally'
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'cashbook_ledgers' and column_name = 'origin') then
    alter table public.cashbook_ledgers add column origin text not null default 'admin';
    update public.cashbook_ledgers set origin = 'old';
  end if;
end $$;
alter table public.cashbook_ledgers add column if not exists ic_hint text;
alter table public.cashbook_ledgers add column if not exists ic_company text;
alter table public.cashbook_ledgers add column if not exists ic_ledger text;
alter table public.cashbook_ledgers add column if not exists ic_by text;
alter table public.cashbook_ledgers add column if not exists ic_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'cashbook_ledgers_origin_chk') then
    alter table public.cashbook_ledgers add constraint cashbook_ledgers_origin_chk check (origin in ('tally', 'admin', 'old'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cashbook_ledgers_ic_chk') then
    alter table public.cashbook_ledgers add constraint cashbook_ledgers_ic_chk
      check ((ic_company is null) = (ic_ledger is null) and (ic_ledger is null or length(ic_ledger) <= 300));
  end if;
end $$;

-- 2) only the Admin adds a ledger by hand (the Tally refresh runs as the table owner)
drop policy if exists p_cbl_ins on public.cashbook_ledgers;
create policy p_cbl_ins on public.cashbook_ledgers for insert to authenticated
  with check ((select public.my_role()) = 'admin');

-- 3) Tally refresh: in_tally, ic_hint, new ledgers
create or replace function public.cashbook_ledgers_tally_refresh()
returns jsonb language plpgsql security definer set search_path = public as $$
declare added integer := 0; marked integer := 0;
begin
  if not recon_is_system() and my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  create temp table if not exists _cbl_tally(name text, cc text, n int) on commit drop;
  truncate _cbl_tally;
  insert into _cbl_tally
  select btrim(e->>'ledger'), v.counter_company, count(*)::int
  from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) e
  where v.company = 'Nabiad-Cash & Bank' and v.vtype in ('Receipt', 'Payment') and v.vdate >= date '2026-01-01'
    and not v.deleted and not v.cancelled
    and exists (select 1 from jsonb_array_elements(v.entries) c where c->>'ledger' = 'Cash')
    and e->>'ledger' <> 'Cash' and length(btrim(e->>'ledger')) between 1 and 300
  group by 1, 2;

  insert into cashbook_ledgers(name, kind, created_by, origin, in_tally)
    select distinct on (lower(t.name)) t.name, 'both', 'Tally sync', 'tally', true from _cbl_tally t
    order by lower(t.name), t.name
    on conflict (lower(name)) do nothing;
  get diagnostics added = row_count;

  -- hint = the unit company on most (>= 70%, at least 3) of this ledger's cash vouchers
  update cashbook_ledgers c set
    in_tally = x.name is not null,
    origin = case when x.name is not null then 'tally' else c.origin end,
    ic_hint = x.hint
  from (
    select c2.id, t.name,
      (select h.cc from (select cc, sum(n) s from _cbl_tally where lower(name) = lower(c2.name) and cc is not null group by cc) h
        where h.s >= 3 and h.s >= 0.7 * (select sum(n) from _cbl_tally where lower(name) = lower(c2.name))
        order by h.s desc limit 1) as hint
    from cashbook_ledgers c2
    left join (select distinct lower(name) ln, min(name) name from _cbl_tally group by 1) t on t.ln = lower(c2.name)
  ) x
  where x.id = c.id and (c.in_tally is distinct from (x.name is not null) or c.ic_hint is distinct from x.hint
    or (x.name is not null and c.origin <> 'tally'));
  get diagnostics marked = row_count;
  return jsonb_build_object('added', added, 'changed', marked);
end $$;
revoke all on function public.cashbook_ledgers_tally_refresh() from public, anon;
grant execute on function public.cashbook_ledgers_tally_refresh() to authenticated;

-- 4) Admin: inter-company map (unit company + the unit's own ledger); null clears it
create or replace function public.cashbook_ledger_ic_set(p_id bigint, p_company text, p_ledger text)
returns public.cashbook_ledgers language plpgsql security definer set search_path = public as $$
declare who text := (select name from profiles where id = auth.uid()); r cashbook_ledgers;
  co text := nullif(btrim(coalesce(p_company, '')), ''); led text := nullif(btrim(coalesce(p_ledger, '')), '');
begin
  if my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  if (co is null) <> (led is null) then raise exception 'ic_need_both'; end if;
  if co is not null and not exists (select 1 from tally_ledgers where company = co and name = led) then
    raise exception 'unknown_tally_ledger';
  end if;
  update cashbook_ledgers set ic_company = co, ic_ledger = led, ic_by = case when co is null then null else who end,
    ic_at = case when co is null then null else now() end, updated_at = now()
  where id = p_id returning * into r;
  if r.id is null then raise exception 'ledger_not_found'; end if;
  insert into audit_log(user_name, tbl, action, row_key, new)
    values (who, 'cashbook_ledgers', 'update', r.name, jsonb_build_object('ic_company', co, 'ic_ledger', led));
  return r;
end $$;
revoke all on function public.cashbook_ledger_ic_set(bigint, text, text) from public, anon;
grant execute on function public.cashbook_ledger_ic_set(bigint, text, text) to authenticated;

-- 5) first refresh, then switch off names Tally never used with Cash (kept, not deleted)
select public.cashbook_ledgers_tally_refresh();
update public.cashbook_ledgers set active = false, updated_at = now()
  where not in_tally and active and origin = 'old';

-- 6) the Cash Book sync cron also refreshes the ledger list
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('cash_tally_sync', '4,19,34,49 * * * *',
      $c$select public.cash_tally_sync_from_mirror(((now() at time zone 'Asia/Dhaka')::date - 14), (now() at time zone 'Asia/Dhaka')::date, false); select public.cashbook_ledgers_tally_refresh()$c$);
  end if;
end $$;

commit;
