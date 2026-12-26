-- NABIAD: live Tally sync, database part (Bridge 1.9.0).
--
-- Why: the Bridge copied Tally once a night and only ever added or updated rows by name. A ledger renamed in Tally
-- therefore left its old name behind in tally_ledgers (77 such names on 2026-12-26, two with an opening balance that
-- was counted twice), vouchers older than 60 days kept the old name for days, and the app's own maps (bank account,
-- party, Cash Book, ROI, Sales groups) still pointed at the old name.
--
-- What this adds (no existing row changes when the file is run):
--   * tally_rename_log: what was renamed, when, and how many vouchers changed. Admin and Boss read; nobody writes by API.
--   * tally_rename_master(company, kind, old, new, days): the Bridge calls it when the SAME Tally master (same GUID) has a
--     new name. Works through the vouchers in slices of about three months, one slice per call, so each call stays inside
--     the 8 second API limit (a scan of the largest company took 3.9 seconds on 2026-12-26). Renames the ledger in the mirrored vouchers
--     and monthly summary, then moves the app's maps, then drops the old row. Amounts, dates and GUIDs never change.
--   * tally_prune_masters(company, kind, names): after a complete ledger / group list from Tally, removes names Tally no
--     longer has. A name the monthly summary still uses (old vouchers not re-read yet) is kept, with opening 0 (its balance is under the new name).
--     Refuses when a large share would go (a wrong or partial answer).
--   * tally_live_touch(company, months): rebuilds only the changed months of one company in tally_ledger_month, so P&L,
--     Group Finance and ROI follow a live change without the full rebuild (about 20 to 35 seconds of database work).
--   * tally_bi_refresh(): same compute as schema_group_bi.sql. While live touches keep the summary current, the full rebuild
--     runs at most every 3 hours; after a nightly or manual sync it runs at the next tick, as before.
--
-- Who can call: only the registered Bridge login (is_tally_bridge()).
-- Cash Book: days already saved keep the name they were saved with; the old name stays in the Cash Book list and the new
-- name gets the same settings.
--
-- Apply: owner approval, Bridge idle, fresh backup first:  select make_backup('manual');
-- Needs schema_group_bi.sql, schema_group_pl.sql, schema_cashbank_reconcile.sql, schema_cashbook_ledger_tally.sql,
-- schema_distribution_party_ledger_map.sql, schema_sales_ledger_login.sql, schema_group_roi.sql. Safe to run twice.
-- Verify afterwards (read-only):
--   select proname from pg_proc where proname in ('tally_rename_master', 'tally_prune_masters', 'tally_live_touch');
--   select * from public.tally_rename_log order by at desc limit 20;
-- Rollback: turn live sync off in the Bridge, run the tally_bi_refresh() block of schema_group_bi.sql again, then
--   drop function public.tally_rename_master(text, text, text, text, integer);
--   drop function public.tally_prune_masters(text, text, text[]);
--   drop function public.tally_live_touch(text, date[]);
--   (tally_rename_log can stay: it lists every rename, so one can be reversed by hand.)

create table if not exists public.tally_rename_log (
  id bigserial primary key,
  company text not null,
  kind text not null check (kind in ('ledger', 'group')),
  old_name text not null,
  new_name text not null,
  vouchers integer not null default 0,
  next_day date,                       -- first voucher date not looked at yet
  done boolean not null default false,
  at timestamptz not null default now()
);
alter table public.tally_rename_log enable row level security;
revoke all on public.tally_rename_log from public, anon, authenticated;
grant select on public.tally_rename_log to authenticated;
drop policy if exists tally_rename_log_r on public.tally_rename_log;
create policy tally_rename_log_r on public.tally_rename_log for select to authenticated
  using ((select public.my_role()) in ('admin', 'boss'));

create or replace function public.tally_rename_master(p_company text, p_kind text, p_old text, p_new text, p_days integer default 92)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  changed integer := 0; log_id bigint; from_day date; last_day date; claims text;
  days integer := least(greatest(coalesce(p_days, 92), 1), 366);
  vacated boolean;
begin
  if not is_tally_bridge() then raise exception 'bridge only' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('ledger', 'group') or coalesce(p_company, '') = '' or coalesce(btrim(p_old), '') = ''
     or coalesce(btrim(p_new), '') = '' or p_old = p_new or length(p_new) > 300 then
    raise exception 'bad rename' using errcode = '22023';
  end if;
  -- one rename per company at a time
  if not pg_try_advisory_xact_lock(hashtext('tally_rename:' || p_company)) then
    return jsonb_build_object('changed', 0, 'more', true, 'busy', true);
  end if;

  select id, next_day into log_id, from_day from tally_rename_log
   where company = p_company and kind = p_kind and old_name = p_old and new_name = p_new and not done order by id desc limit 1;
  if log_id is null then
    if p_kind = 'ledger' and not exists (select 1 from tally_ledgers where company = p_company and name = p_old)
       or p_kind = 'group' and not exists (select 1 from tally_groups where company = p_company and name = p_old) then
      return jsonb_build_object('changed', 0, 'more', false);   -- already done or never mirrored
    end if;
    insert into tally_rename_log (company, kind, old_name, new_name) values (p_company, p_kind, p_old, p_new) returning id into log_id;
  end if;

  if p_kind = 'ledger' then
    if from_day is null then select min(vdate) into from_day from tally_vouchers where company = p_company; end if;
    select max(vdate) into last_day from tally_vouchers where company = p_company;
    update tally_vouchers v set entries = (
        select jsonb_agg(case when e.x->>'ledger' = p_old then jsonb_set(e.x, '{ledger}', to_jsonb(p_new)) else e.x end order by e.o)
          from jsonb_array_elements(v.entries) with ordinality e(x, o))
     where v.company = p_company and v.vdate >= from_day and v.vdate < from_day + days
       and v.entries @> jsonb_build_array(jsonb_build_object('ledger', p_old));
    get diagnostics changed = row_count;
    update tally_rename_log set vouchers = vouchers + changed, next_day = from_day + days where id = log_id;
    if from_day + days <= last_day then return jsonb_build_object('changed', changed, 'more', true); end if;
  end if;

  -- the full rebuild of the monthly summary must not run at the same moment
  if not pg_try_advisory_xact_lock(hashtext('tally_bi_refresh')) then
    return jsonb_build_object('changed', changed, 'more', true, 'busy', true);
  end if;
  -- a chain (B -> C, then A -> B): B's own settings have moved to C, so what is left under B is replaced by A's
  vacated := exists (select 1 from tally_rename_log where company = p_company and kind = p_kind and old_name = p_new and done and at > now() - interval '1 day');

  -- last slice: masters, monthly summary and the app's own maps, all in this one transaction.
  -- The app tables have per-user write guards and an audit trigger; this is a system change, so it runs without a user.
  claims := current_setting('request.jwt.claims', true);
  perform set_config('request.jwt.claims', '', true);

  if p_kind = 'ledger' then
    insert into tally_ledgers (company, name, parent, opening)
      select company, p_new, parent, opening from tally_ledgers where company = p_company and name = p_old
      on conflict (company, name) do nothing;
    delete from tally_ledgers where company = p_company and name = p_old;
    insert into tally_ledger_month (company, ledger, m, dr, cr, n)
      select company, p_new, m, dr, cr, n from tally_ledger_month where company = p_company and ledger = p_old
      on conflict (company, m, ledger) do update set dr = tally_ledger_month.dr + excluded.dr, cr = tally_ledger_month.cr + excluded.cr,
        n = tally_ledger_month.n + excluded.n;
    delete from tally_ledger_month where company = p_company and ledger = p_old;

    update bank_tally_map set ledger = p_new, updated_by = 'Tally rename', updated_at = now() where company = p_company and ledger = p_old;
    update cashbook_ledgers set ic_ledger = p_new where ic_company = p_company and ic_ledger = p_old;
    if p_company = 'Nabiad Distribution Ltd.' then
      update distribution_party_ledger_map set ledger = p_new where ledger = p_old
         and not exists (select 1 from distribution_party_ledger_map x where lower(btrim(x.ledger)) = lower(btrim(p_new)) and x.ledger <> p_old);
    end if;
    if p_company = 'Nabiad-Cash & Bank' then
      insert into cashbook_ledgers (name, kind, cat_r, cat_p, bank_code, active, created_by, origin, in_tally, ic_company, ic_ledger, ic_by, ic_at)
        select btrim(p_new), kind, cat_r, cat_p, bank_code, active, 'Tally rename', 'tally', in_tally, ic_company, ic_ledger, ic_by, ic_at
          from cashbook_ledgers where lower(name) = lower(btrim(p_old))
        on conflict (lower(name)) do update set kind = excluded.kind, cat_r = excluded.cat_r, cat_p = excluded.cat_p, bank_code = excluded.bank_code,
          ic_company = excluded.ic_company, ic_ledger = excluded.ic_ledger, ic_by = excluded.ic_by, ic_at = excluded.ic_at
          where vacated and lower(cashbook_ledgers.name) <> lower(btrim(p_old));
      if p_old like '% (renaming %)' then delete from cashbook_ledgers where name = btrim(p_old); end if;   -- temporary name of a swap
      update cash_tally_vouchers set ledger = btrim(p_new) where ledger = btrim(p_old);
    end if;
  else
    insert into tally_groups (company, name, parent)
      select company, p_new, parent from tally_groups where company = p_company and name = p_old on conflict (company, name) do nothing;
    delete from tally_groups where company = p_company and name = p_old;
    update tally_groups set parent = p_new where company = p_company and parent = p_old;
    update tally_ledgers set parent = p_new where company = p_company and parent = p_old;
    -- same group, new name: the Sales logins that could see it keep seeing it
    insert into sales_group_access (user_id, company, grp, created_by)
      select user_id, company, p_new, created_by from sales_group_access where company = p_company and grp = p_old on conflict do nothing;
    delete from sales_group_access where company = p_company and grp = p_old;
  end if;
  insert into tally_roi_rules (company, kind, name, role, updated_by)
    select company, kind, p_new, role, updated_by from tally_roi_rules where company = p_company and kind = p_kind and name = p_old
    on conflict do nothing;
  delete from tally_roi_rules where company = p_company and kind = p_kind and name = p_old;

  update tally_rename_log set done = true where id = log_id;
  perform set_config('request.jwt.claims', coalesce(claims, ''), true);
  return jsonb_build_object('changed', changed, 'more', false);
end $$;
revoke all on function public.tally_rename_master(text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.tally_rename_master(text, text, text, text, integer) to authenticated;

create or replace function public.tally_prune_masters(p_company text, p_kind text, p_names text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare total integer; gone text[]; used text[] := '{}'; removed integer := 0;
begin
  if not is_tally_bridge() then raise exception 'bridge only' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('ledger', 'group') or coalesce(cardinality(p_names), 0) = 0 then
    raise exception 'bad list' using errcode = '22023';
  end if;
  if p_kind = 'ledger' then
    select count(*), coalesce(array_agg(name) filter (where name <> all (p_names)), '{}') into total, gone from tally_ledgers where company = p_company;
  else
    select count(*), coalesce(array_agg(name) filter (where name <> all (p_names)), '{}') into total, gone from tally_groups where company = p_company;
  end if;
  if cardinality(gone) = 0 then return jsonb_build_object('removed', 0, 'kept', 0); end if;
  if cardinality(gone) > greatest(3, total / 4) then
    return jsonb_build_object('removed', 0, 'kept', cardinality(gone), 'refused', true);
  end if;
  if p_kind = 'ledger' then
    select coalesce(array_agg(distinct ledger), '{}') into used from tally_ledger_month where company = p_company and ledger = any (gone);
    delete from tally_ledgers where company = p_company and name = any (gone) and name <> all (used);
    get diagnostics removed = row_count;
    update tally_ledgers set opening = 0 where company = p_company and name = any (used) and opening is distinct from 0;
  else
    select coalesce(array_agg(distinct parent), '{}') into used
      from (select parent from tally_ledgers where company = p_company and parent = any (gone)
            union select parent from tally_groups where company = p_company and parent = any (gone) and name <> all (gone)) x;
    delete from tally_groups where company = p_company and name = any (gone) and name <> all (used);
    get diagnostics removed = row_count;
  end if;
  return jsonb_build_object('removed', removed, 'kept', cardinality(gone) - removed);
end $$;
revoke all on function public.tally_prune_masters(text, text, text[]) from public, anon, authenticated;
grant execute on function public.tally_prune_masters(text, text, text[]) to authenticated;

-- Rebuild the changed months of one company. Same rules as tally_bi_refresh(). False = a full rebuild is running; try again.
create or replace function public.tally_live_touch(p_company text, p_months date[])
returns boolean language plpgsql security definer set search_path = public as $$
declare ms date[];
begin
  if not is_tally_bridge() then raise exception 'bridge only' using errcode = '42501'; end if;
  select array_agg(distinct date_trunc('month', x)::date) into ms from unnest(p_months) x where x is not null;
  if coalesce(p_company, '') = '' or coalesce(cardinality(ms), 0) = 0 or cardinality(ms) > 24 then
    raise exception 'bad months' using errcode = '22023';
  end if;
  if not pg_try_advisory_xact_lock(hashtext('tally_bi_refresh')) then return false; end if;
  delete from tally_ledger_month where company = p_company and m = any (ms);
  insert into tally_ledger_month (company, ledger, m, dr, cr, n)
  select v.company, x->>'ledger', date_trunc('month', v.vdate)::date,
         coalesce(sum(-(x->>'amount')::numeric) filter (where (x->>'amount')::numeric < 0), 0),
         coalesce(sum((x->>'amount')::numeric) filter (where (x->>'amount')::numeric > 0), 0),
         count(*)
    from unnest(ms) mm join tally_vouchers v on v.company = p_company and v.vdate >= mm and v.vdate < (mm + interval '1 month')::date
         cross join lateral jsonb_array_elements(v.entries) x
   where not v.deleted and not v.cancelled and jsonb_typeof(v.entries) = 'array'
     and not public.tally_bi_non_accounting(v.vtype)
     and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'
   group by 1, 2, 3;
  -- the voucher count is left to the full rebuild: counting a whole company here would take seconds
  update tally_bi_company set last_synced_at = now(),
         last_vdate = (select vdate from tally_vouchers where company = p_company and not deleted and not cancelled order by vdate desc limit 1)
   where company = p_company;
  insert into tally_refresh_state (job, sig, computed_at, checked_at) values ('live', 'live', now(), now())
    on conflict (job) do update set computed_at = excluded.computed_at, checked_at = excluded.checked_at;
  return true;
end $$;
revoke all on function public.tally_live_touch(text, date[]) from public, anon, authenticated;
grant execute on function public.tally_live_touch(text, date[]) to authenticated;

-- schema_group_bi.sql body; new: the live-sync rule after the unchanged check.
create or replace function public.tally_bi_refresh(p_force boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_sig text := public.tally_input_sig();   -- read before computing, so a write during the build triggers the next one
  st record;
begin
  if not pg_try_advisory_xact_lock(hashtext('tally_bi_refresh')) then return; end if;
  select * into st from tally_refresh_state where job = 'group_bi' for update;
  if not p_force and found and st.sig = v_sig and st.computed_at > now() - interval '24 hours' then
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'group_bi';
    return;
  end if;
  -- live sync is keeping the changed months current: no full rebuild more often than every 3 hours,
  -- unless a nightly or manual sync has finished since the last one
  if not p_force and st.computed_at > now() - interval '3 hours'
     and exists (select 1 from tally_refresh_state where job = 'live' and computed_at > now() - interval '20 minutes')
     and not exists (select 1 from tally_sync_runs where finished_at > st.computed_at) then
    update tally_refresh_state set checked_at = now(), skipped = skipped + 1 where job = 'group_bi';
    return;
  end if;
  delete from tally_ledger_month;
  insert into tally_ledger_month (company, ledger, m, dr, cr, n)
  select v.company, x->>'ledger', date_trunc('month', v.vdate)::date,
         coalesce(sum(-(x->>'amount')::numeric) filter (where (x->>'amount')::numeric < 0), 0),
         coalesce(sum((x->>'amount')::numeric) filter (where (x->>'amount')::numeric > 0), 0),
         count(*)
    from tally_vouchers v cross join lateral jsonb_array_elements(v.entries) x
   where not v.deleted and not v.cancelled and v.vdate is not null and jsonb_typeof(v.entries) = 'array'
     and not public.tally_bi_non_accounting(v.vtype)
     and x->>'ledger' is not null and (x->>'amount') ~ '^-?[0-9]+(\.[0-9]+)?$'
   group by 1, 2, 3;
  delete from tally_bi_company;
  insert into tally_bi_company (company, last_vdate, first_vdate, last_synced_at, vouchers)
  select company, max(vdate) filter (where not deleted and not cancelled), min(vdate) filter (where not deleted and not cancelled),
         max(synced_at), count(*) filter (where not deleted and not cancelled)
    from tally_vouchers group by company;
  insert into tally_refresh_state (job, sig, computed_at, checked_at) values ('group_bi', v_sig, now(), now())
    on conflict (job) do update set sig = excluded.sig, computed_at = excluded.computed_at, checked_at = excluded.checked_at;
end $$;
revoke all on function public.tally_bi_refresh(boolean) from public, anon, authenticated;
