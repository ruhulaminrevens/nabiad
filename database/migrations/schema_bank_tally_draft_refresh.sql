-- Bank Closing drafts kept up to date from Tally (migration order 45). Apply after schema_ic_reconcile_v2.sql (order 44).
--
-- Owner request 2026-12-03: "Nabiad Cash & Bank-এর Tally data দেখে last update পর্যন্ত Bank Closing update করে দিন".
-- Until now bank_tally_fill_drafts() (order 41) was run once by hand and never replaced an existing draft, so a
-- draft went stale when Tally vouchers were added or edited later, and a discarded draft (14.11) was never made again.
--
-- bank_tally_refresh_drafts(p_to): for every Tally day after the last saved Bank Closing (at most 60 days back) up to
-- p_to (default: today in Dhaka):
--   * a day with a saved closing is never touched;
--   * a draft saved by a person (updated_by is not 'Tally sync') is never touched;
--   * otherwise the draft is (re)written = each mapped daily account's last saved closing + Tally movement up to that day.
-- Drafts stay drafts: staff check the statement and press Save (owner decision 2026-12-02).
-- A cron job runs it every 30 minutes; an audit row is written only when a draft was added or changed.
--
-- Backup made by this file before anything is written: balance_drafts_backup_20261203b.
-- Rollback:
--   select cron.unschedule('bank_tally_drafts');
--   delete from public.balance_drafts where updated_by = 'Tally sync';
--   insert into public.balance_drafts select * from public.balance_drafts_backup_20261203b b
--     where not exists (select 1 from public.balance_drafts d where d.date = b.date);
--   drop function public.bank_tally_refresh_drafts(date);

begin;

create table if not exists public.balance_drafts_backup_20261203b as table public.balance_drafts;
alter table public.balance_drafts_backup_20261203b enable row level security;
revoke all on public.balance_drafts_backup_20261203b from public, anon, authenticated;

create or replace function public.bank_tally_refresh_drafts(p_to date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare hi date := coalesce(p_to, (now() at time zone 'Asia/Dhaka')::date); lo date; d date; drow jsonb;
  cur_data jsonb; cur_by text; ins int := 0; upd int := 0; same int := 0; kept jsonb := '[]';
begin
  if not recon_is_system() and my_role() is distinct from 'admin' then raise exception 'admin only' using errcode = '42501'; end if;
  select greatest(coalesce(max(date) + 1, hi - 60), hi - 60) into lo from balances where date <= hi;
  if lo > hi then return jsonb_build_object('from', lo, 'to', hi, 'inserted', 0, 'updated', 0, 'unchanged', 0, 'kept', kept); end if;
  -- anchor = each mapped daily account's last saved closing before the first open day; Tally moves read once
  create temp table if not exists _rd_anchor(code text, date date, total numeric) on commit drop;
  create temp table if not exists _rd_moves(code text, vdate date, mv numeric, n int) on commit drop;
  truncate _rd_anchor; truncate _rd_moves;
  insert into _rd_anchor
    select m.code, an.date, an.total from bank_tally_map m
    join accounts ac on ac.code = m.code and ac.daily and ac.status = 'Active'
    join lateral (select b.date, b.total from balances b where b.code = m.code and b.date < lo order by b.date desc limit 1) an on true;
  insert into _rd_moves select * from bank_tally_moves(coalesce((select min(date) from _rd_anchor), lo), hi);
  for d in
    select distinct v.vdate from tally_vouchers v
    where v.company = 'Nabiad-Cash & Bank' and v.vdate between lo and hi and not v.deleted and not v.cancelled
    order by 1
  loop
    continue when exists (select 1 from balances where date = d);
    cur_data := null; cur_by := null;
    select data, updated_by into cur_data, cur_by from balance_drafts where date = d;
    if cur_data is not null and cur_by is distinct from 'Tally sync' then kept := kept || to_jsonb(d); continue; end if;
    select jsonb_object_agg(x.code, jsonb_build_object('tot', x.tot, 'rem', 'Tally draft')) into drow
    from (select an.code, trim_scale(round(an.total + coalesce((select sum(t.mv) from _rd_moves t where t.code = an.code and t.vdate > an.date and t.vdate <= d), 0), 2)) as tot
          from _rd_anchor an) x;
    continue when drow is null;
    if cur_data is null then
      insert into balance_drafts(date, data, updated_by, updated_at) values (d, drow, 'Tally sync', now())
        on conflict (date) do nothing;
      ins := ins + 1;
    elsif cur_data is distinct from drow then
      update balance_drafts set data = drow, updated_at = now() where date = d and updated_by = 'Tally sync';
      upd := upd + 1;
    else
      same := same + 1;
    end if;
  end loop;
  if ins + upd > 0 then
    insert into audit_log(user_name, tbl, action, row_key, new)
      values (coalesce((select name from profiles where id = auth.uid()), 'system'), 'balance_drafts', 'tally_refresh',
        concat_ws(' .. ', lo, hi), jsonb_build_object('inserted', ins, 'updated', upd, 'kept', kept));
  end if;
  return jsonb_build_object('from', lo, 'to', hi, 'inserted', ins, 'updated', upd, 'unchanged', same, 'kept', kept);
end $$;
revoke all on function public.bank_tally_refresh_drafts(date) from public, anon;
grant execute on function public.bank_tally_refresh_drafts(date) to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('bank_tally_drafts', '9,39 * * * *', $c$select public.bank_tally_refresh_drafts()$c$);
  end if;
end $$;

-- bring the drafts up to date now
select public.bank_tally_refresh_drafts();

commit;
