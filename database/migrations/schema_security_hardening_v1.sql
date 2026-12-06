-- Nabiad Security Hardening v1 (SEC-01, SEC-04, SEC-06, SEC-07, SEC-13)
-- STATUS: Staged / NOT applied to production. Requires explicit owner approval and manual backup first:
--   select make_backup('manual');
-- Safe to run twice (idempotent). Uses (select my_role()) initplan form on all updated RLS policies.
--
-- PREFLIGHT CHECKS (run read-only before applying to production):
--   1. Check existing user_avatars rows all match strict base64 jpeg/png/webp:
--      select user_id, left(img, 40) from public.user_avatars
--       where img !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' or length(img) > 150000;
--      (Expected: 0 rows. If any row fails, remove/re-upload it before applying.)
--   2. Confirm one-time historical import ("Old file (Foysal)") is no longer needed without auditing.
--
-- EXPECTED EFFECTS:
--   - SEC-01: user_avatars table CHECK + set_my_avatar() + admin_set_avatar() accept ONLY strict
--     base64 jpeg/png/webp data URIs (blocking SVG/HTML/attribute-breakout XSS payloads at DB layer).
--   - SEC-04: audit_trg() no longer skips rows where entered_by = 'Old file (Foysal)' (closes audit
--     evasion backdoor).
--   - SEC-06: profiles SELECT restricted to own row OR active role; user_avatars SELECT restricted to
--     active role (deactivated/unapproved users can no longer enumerate the directory).
--   - SEC-07: clear_audit(before) enforces a 90-day minimum audit retention floor.
--   - SEC-13: touch_updated_at() pins SET search_path = ''; p_rem_upd adds WITH CHECK; push_subs
--     policies require active role.
--
-- ROLLBACK STRATEGY:
--   Re-apply the original definitions from schema.sql (p_prof_read), schema_v2.sql (p_rem_upd),
--   schema_v4.sql (clear_audit), and schema_v6.sql (touch_updated_at, user_avatars check,
--   p_ava_read, set_my_avatar, admin_set_avatar, push_subs policies, audit_trg), then re-apply
--   the (select my_role()) initplan wrapper where needed.

-- 1) SEC-01: strict base64 jpeg/png/webp allowlist on user_avatars + RPCs
do $$
declare c_name text;
begin
  if to_regclass('public.user_avatars') is not null then
    for c_name in
      select conname from pg_constraint
       where conrelid = 'public.user_avatars'::regclass and contype = 'c'
    loop
      execute format('alter table public.user_avatars drop constraint %I', c_name);
    end loop;
    alter table public.user_avatars
      add constraint user_avatars_img_strict_chk
      check (img ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' and length(img) <= 150000);
  end if;
end $$;

create or replace function public.set_my_avatar(a text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or my_role() is null then raise exception 'not_allowed'; end if;
  if a is null or a = '' then
    delete from public.user_avatars where user_id = auth.uid();
    return;
  end if;
  if length(a) > 150000 or a !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
    raise exception 'bad_image';
  end if;
  insert into public.user_avatars(user_id, img, updated_at) values (auth.uid(), a, now())
    on conflict (user_id) do update set img = excluded.img, updated_at = now();
end $$;
revoke execute on function public.set_my_avatar(text) from anon, public;
grant execute on function public.set_my_avatar(text) to authenticated;

create or replace function public.admin_set_avatar(p_user uuid, a text) returns void
language plpgsql security definer set search_path = public as $$
declare em text;
begin
  if my_role() is distinct from 'admin' then raise exception 'admin_only'; end if;
  select email into em from public.profiles where id = p_user;
  if em is null then raise exception 'no_user'; end if;
  if a is null or a = '' then
    delete from public.user_avatars where user_id = p_user;
  else
    if length(a) > 150000 or a !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' then
      raise exception 'bad_image';
    end if;
    insert into public.user_avatars(user_id, img, updated_at) values (p_user, a, now())
      on conflict (user_id) do update set img = excluded.img, updated_at = now();
  end if;
  insert into public.audit_log(user_name, tbl, action, row_key, new)
    values ((select name from public.profiles where id = auth.uid()), 'users', 'update', em, jsonb_build_object('event', 'photo_changed'));
end $$;
revoke execute on function public.admin_set_avatar(uuid, text) from anon, public;
grant execute on function public.admin_set_avatar(uuid, text) to authenticated;

-- 2) SEC-04: remove legacy 'Old file (Foysal)' audit bypass from audit_trg()
create or replace function public.audit_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; r jsonb; k text; nm text;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  r := coalesce(n, o);
  if tg_op = 'UPDATE' and o = n then return null; end if;
  k := case tg_table_name
    when 'cheques'  then (r->>'code') || ' · ' || (r->>'chq_no')
    when 'balances' then (r->>'date') || ' · ' || (r->>'code')
    when 'accounts' then r->>'code'
    when 'books'    then (r->>'code') || ' · ' || coalesce(r->>'first_leaf','') || '–' || coalesce(r->>'last_leaf','')
    when 'cheque_status' then coalesce((select code || ' · ' || chq_no from cheques where id = (r->>'cheque_id')::uuid), '?') || ' → ' || (r->>'new_status')
    when 'profiles' then r->>'email'
    when 'cash_records' then 'Cash ' || (r->>'date') || ' (' || (r->>'status') || ')'
    when 'dist_collections' then 'Collection ' || (r->>'date') || ' · ' || (r->>'party') || ' · ' || (r->>'amount')
    when 'dist_parties' then 'Party ' || (r->>'name')
    when 'leaf_marks' then 'Leaf ' || (r->>'code') || ' · ' || (r->>'leaf_no') || ' (' || (r->>'kind') || ')'
    when 'inv_orders' then (case r->>'ch' when 'nir' then 'Niramoy ' else 'Order ' end) || (r->>'date') || ' · ' || coalesce(nullif(r->>'party',''), r->>'transport', '') || ' · ' || coalesce(r->>'value','0') || ' (' || (r->>'status') || ')'
    when 'inv_items' then 'Item ' || (r->>'name')
    when 'inv_demand' then 'Demand ' || (r->>'ch') || ' ' || (r->>'month')
    when 'rm_daily' then 'RM ' || (r->>'product') || ' ' || (r->>'date')
    when 'rm_products' then 'RM product ' || (r->>'code')
    when 'rm_ledger' then 'RM ledger ' || (r->>'party') || ' ' || (r->>'date')
    when 'inv_locks' then 'Lock ' || (r->>'month')
    when 'cashbook_days' then 'Cash Book ' || (r->>'date') || ' (' || (r->>'status') || ')'
    else r->>'id' end;
  select name into nm from profiles where id = auth.uid();
  insert into audit_log(user_name, tbl, action, row_key, old, new)
    values (coalesce(nm, 'system'), tg_table_name, lower(tg_op), k, o, n);
  return null;
end $$;

-- 3) SEC-06: replace USING (true) SELECT policies on profiles & user_avatars (initplan-safe)
do $$
begin
  if to_regclass('public.profiles') is not null then
    drop policy if exists p_prof_read on public.profiles;
    create policy p_prof_read on public.profiles
      for select to authenticated
      using (id = (select auth.uid()) or (select my_role()) is not null);
  end if;
  if to_regclass('public.user_avatars') is not null then
    drop policy if exists p_ava_read on public.user_avatars;
    create policy p_ava_read on public.user_avatars
      for select to authenticated
      using ((select my_role()) is not null);
  end if;
end $$;

-- 4) SEC-07: enforce 90-day minimum audit log retention floor in clear_audit()
create or replace function public.clear_audit(before timestamptz) returns int
language plpgsql security definer set search_path = public as $$
declare n int; nm text;
begin
  if coalesce(my_role(), '') <> 'admin' then raise exception 'not allowed'; end if;
  if before is null or before > now() - interval '90 days' then
    raise exception 'audit_retention_min_90d: cannot clear audit rows newer than 90 days';
  end if;
  delete from audit_log where at < before; get diagnostics n = row_count;
  select name into nm from profiles where id = auth.uid();
  insert into audit_log(user_name, tbl, action, row_key, old, new)
    values (coalesce(nm, 'admin'), 'audit_log', 'delete', n || ' rows cleared (before ' || to_char(before at time zone 'Asia/Dhaka', 'DD-MM-YYYY') || ')', null, null);
  return n;
end $$;
revoke execute on function public.clear_audit(timestamptz) from anon, public;
grant execute on function public.clear_audit(timestamptz) to authenticated;

-- 5) SEC-13: pin search_path on touch_updated_at(); tighten reminders UPDATE WITH CHECK & push_subs active-role checks
create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
begin
  if to_regclass('public.reminders') is not null then
    drop policy if exists p_rem_upd on public.reminders;
    create policy p_rem_upd on public.reminders for update to authenticated
      using ((select my_role()) is not null and (user_id = (select auth.uid()) or for_role = 'all' or (select my_role()) = 'admin'))
      with check ((select my_role()) is not null and (user_id = (select auth.uid()) or for_role = 'all' or (select my_role()) = 'admin'));
  end if;
  if to_regclass('public.push_subs') is not null then
    drop policy if exists ps_sel on public.push_subs;
    drop policy if exists ps_ins on public.push_subs;
    drop policy if exists ps_upd on public.push_subs;
    drop policy if exists ps_del on public.push_subs;
    create policy ps_sel on public.push_subs for select to authenticated using (user_id = (select auth.uid()) and (select my_role()) is not null);
    create policy ps_ins on public.push_subs for insert to authenticated with check (user_id = (select auth.uid()) and (select my_role()) is not null);
    create policy ps_upd on public.push_subs for update to authenticated using (user_id = (select auth.uid()) and (select my_role()) is not null) with check (user_id = (select auth.uid()) and (select my_role()) is not null);
    create policy ps_del on public.push_subs for delete to authenticated using (user_id = (select auth.uid()) and (select my_role()) is not null);
  end if;
end $$;
