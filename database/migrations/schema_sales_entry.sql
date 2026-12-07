-- NABIAD: Sales Team phase 3 (v6.249): sales logins enter orders and collections.
--
-- What it gives:
--   1. Orders: a sales login adds a Distribution order (inv_orders, ch 'dist') for a party in its Party groups. It lands in
--      staff's Distribution Orders as Pending. The database fixes what the login cannot choose: channel, status Pending,
--      today's date (Asia/Dhaka) on insert, party name / district / ASM from the party master, each line's rate from
--      Items & rates (rate_dist; only active Distribution items), entered_by and user_id. The login may change or delete
--      its own order only while it is Pending; once the office sets Today, Delivered or Cancel it is locked.
--   2. Collections: a sales login adds a Distribution collection (dist_collections) for a party in its groups, status
--      Pending, date today or up to 7 days back, amount > 0, into a deposit account from sales_deposit_accounts().
--      It shows in staff's Distribution Collection; approval works as before. Own and Pending only for change / delete;
--      approved, held or cancelled rows are locked for the login.
--   3. Deposit slip: dist_collection_slips (one per collection: a JPEG/PNG/WebP data URL up to ~700 KB and a note).
--      The sales login writes it for its own Pending collection; Admin, Staff and Boss read it next to the collection.
--   4. sales_deposit_accounts(): code, holder and bank of the active accounts (no account numbers) plus Cash, for the
--      collection form. api_request_guard allows it and the slip table for sales.
--   Month locks (inv_locks) still apply to sales orders.
--
-- Needs schema_sales_role.sql (51) and schema_sales_ledger_login.sql (52). Safe to run twice.
-- Run after a backup: select make_backup('manual');
-- Verify (read-only):
--   select policyname from pg_policies where tablename in ('inv_orders','dist_collections','dist_collection_slips') and policyname like 'sales%';
--   select tgname from pg_trigger where tgname in ('a_sales_order_guard','a_sales_collection_guard');   -- 2 rows
-- Rollback:
--   drop trigger a_sales_order_guard on public.inv_orders; drop trigger a_sales_collection_guard on public.dist_collections;
--   drop policy sales_order_ins on public.inv_orders; drop policy sales_order_upd on public.inv_orders; drop policy sales_order_del on public.inv_orders;
--   drop policy sales_col_ins on public.dist_collections; drop policy sales_col_upd on public.dist_collections; drop policy sales_col_del on public.dist_collections;
--   then run the sales_guard loop of schema_sales_role.sql again (read-only guard) and schema_sales_ledger_login.sql section 3.
begin;

-- 1) orders --------------------------------------------------------------------------------------------------------
create or replace function public.sales_order_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record; k text; v jsonb; r numeric; q numeric; clean jsonb := '{}'::jsonb; d date;
begin
  if public.my_role() is distinct from 'sales' then return coalesce(new, old); end if;
  if tg_op in ('UPDATE', 'DELETE') and (old.user_id is distinct from auth.uid() or old.status <> 'pending' or old.ch <> 'dist') then
    raise exception 'sales_order_locked' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if exists (select 1 from public.inv_locks where month = date_trunc('month', old.date)::date) then raise exception 'month_locked'; end if;
    return old;
  end if;
  select dp.id, dp.name, dp.district, dp.asm into p from public.dist_parties dp
    where dp.id = new.party_id and dp.id in (select public.sales_party_ids_of(auth.uid()));
  if not found then raise exception 'sales_party_not_allowed' using errcode = '42501'; end if;
  for k, v in select * from jsonb_each(case when jsonb_typeof(new.lines) = 'object' then new.lines else '{}'::jsonb end) loop
    q := coalesce((v->>'q')::numeric, 0);
    if q <= 0 then continue; end if;
    select i.rate_dist into r from public.inv_items i where i.id::text = k and i.in_dist and i.active;
    if r is null then raise exception 'sales_item_not_allowed' using errcode = '42501'; end if;
    clean := clean || jsonb_build_object(k, jsonb_build_object('q', q, 'r', r));
  end loop;
  if clean = '{}'::jsonb then raise exception 'sales_order_empty'; end if;
  d := case when tg_op = 'INSERT' then (now() at time zone 'Asia/Dhaka')::date else old.date end;
  if exists (select 1 from public.inv_locks where month = date_trunc('month', d)::date) then raise exception 'month_locked'; end if;
  new.lines := clean; new.ch := 'dist'; new.status := 'pending'; new.delivery_date := null; new.date := d;
  new.party := p.name; new.location := p.district; new.asm := p.asm; new.vehicle := null; new.rent := null;
  new.transport := nullif(left(btrim(coalesce(new.transport, '')), 120), '');
  new.remarks := nullif(left(btrim(coalesce(new.remarks, '')), 500), ''); new.free := nullif(left(btrim(coalesce(new.free, '')), 300), '');
  if tg_op = 'INSERT' then
    new.user_id := auth.uid(); new.created_at := now();
    new.entered_by := coalesce((select pr.name from public.profiles pr where pr.id = auth.uid()), 'Sales') || ' (Sales)';
  else
    new.user_id := old.user_id; new.entered_by := old.entered_by; new.created_at := old.created_at; new.id := old.id;
  end if;
  return new;
end $$;
revoke all on function public.sales_order_guard() from public, anon, authenticated;
-- named to run before inv_order_calc (which then totals the fixed lines) and the month lock check
drop trigger if exists a_sales_order_guard on public.inv_orders;
create trigger a_sales_order_guard before insert or update or delete on public.inv_orders
  for each row execute function public.sales_order_guard();

drop policy if exists sales_order_ins on public.inv_orders;
drop policy if exists sales_order_upd on public.inv_orders;
drop policy if exists sales_order_del on public.inv_orders;
create policy sales_order_ins on public.inv_orders for insert to authenticated
  with check ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending');
create policy sales_order_upd on public.inv_orders for update to authenticated
  using ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending')
  with check ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending');
create policy sales_order_del on public.inv_orders for delete to authenticated
  using ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending');
drop policy if exists sales_guard on public.inv_orders;
create policy sales_guard on public.inv_orders as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales'
         or (ch = 'dist' and lower(btrim(party)) in (select public.my_sales_party_names())))
  with check ((select public.my_role()) is distinct from 'sales'
         or (ch = 'dist' and status = 'pending' and user_id = (select auth.uid()) and party_id in (select public.my_sales_party_ids())));

-- 2) collections ---------------------------------------------------------------------------------------------------
create or replace function public.sales_deposit_accounts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.my_role() is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', a.code, 'holder', a.holder, 'bank', a.bank) order by a.sort, a.code)
                     from public.accounts a where coalesce(a.status, 'Active') = 'Active'), '[]'::jsonb)
         || '[{"code":"Cash","holder":null,"bank":null}]'::jsonb;
end $$;
revoke all on function public.sales_deposit_accounts() from public, anon;
grant execute on function public.sales_deposit_accounts() to authenticated;

create or replace function public.sales_collection_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p record; today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if public.my_role() is distinct from 'sales' then return coalesce(new, old); end if;
  if tg_op in ('UPDATE', 'DELETE') and (old.user_id is distinct from auth.uid() or old.status <> 'pending') then
    raise exception 'sales_collection_locked' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  select dp.id, dp.name, dp.asm into p from public.dist_parties dp
    where dp.id = new.party_id and dp.id in (select public.sales_party_ids_of(auth.uid()));
  if not found then raise exception 'sales_party_not_allowed' using errcode = '42501'; end if;
  if new.amount is null or new.amount <= 0 or new.amount > 100000000 then raise exception 'bad_amount'; end if;
  if new.date is null or new.date > today or new.date < today - 7 then raise exception 'sales_collection_date'; end if;
  if new.account is null or (new.account <> 'Cash' and not exists (select 1 from public.accounts a where a.code = new.account and coalesce(a.status, 'Active') = 'Active')) then
    raise exception 'sales_collection_account';
  end if;
  new.status := 'pending'; new.party := p.name; new.asm := p.asm;
  new.decided_by := null; new.decided_at := null; new.decision_note := null;
  new.remarks := nullif(left(btrim(coalesce(new.remarks, '')), 500), '');
  if tg_op = 'INSERT' then
    new.user_id := auth.uid(); new.created_at := now();
    new.entered_by := coalesce((select pr.name from public.profiles pr where pr.id = auth.uid()), 'Sales') || ' (Sales)';
  else
    new.user_id := old.user_id; new.entered_by := old.entered_by; new.created_at := old.created_at; new.id := old.id;
  end if;
  return new;
end $$;
revoke all on function public.sales_collection_guard() from public, anon, authenticated;
drop trigger if exists a_sales_collection_guard on public.dist_collections;
create trigger a_sales_collection_guard before insert or update or delete on public.dist_collections
  for each row execute function public.sales_collection_guard();

drop policy if exists sales_col_ins on public.dist_collections;
drop policy if exists sales_col_upd on public.dist_collections;
drop policy if exists sales_col_del on public.dist_collections;
create policy sales_col_ins on public.dist_collections for insert to authenticated
  with check ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending');
create policy sales_col_upd on public.dist_collections for update to authenticated
  using ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending')
  with check ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending');
create policy sales_col_del on public.dist_collections for delete to authenticated
  using ((select public.my_role()) = 'sales' and user_id = (select auth.uid()) and status = 'pending');
drop policy if exists sales_guard on public.dist_collections;
create policy sales_guard on public.dist_collections as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales' or party_id in (select public.my_sales_party_ids()))
  with check ((select public.my_role()) is distinct from 'sales'
         or (status = 'pending' and user_id = (select auth.uid()) and party_id in (select public.my_sales_party_ids())));

-- 3) deposit slip --------------------------------------------------------------------------------------------------
create table if not exists public.dist_collection_slips (
  collection_id uuid primary key references public.dist_collections(id) on delete cascade,
  img text check (img is null or (length(img) <= 1000000 and img ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$')),
  note text check (note is null or length(note) <= 500),
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
alter table public.dist_collection_slips enable row level security;
drop policy if exists slip_read on public.dist_collection_slips;
drop policy if exists slip_write on public.dist_collection_slips;
drop policy if exists sales_guard on public.dist_collection_slips;
create policy slip_read on public.dist_collection_slips for select to authenticated
  using ((select public.my_role()) in ('admin', 'staff', 'boss')
         or ((select public.my_role()) = 'sales' and user_id = (select auth.uid())));
-- written for an own, Pending collection (sales) or by Admin / Staff
create policy slip_write on public.dist_collection_slips for all to authenticated
  using ((select public.my_role()) in ('admin', 'staff')
         or exists (select 1 from public.dist_collections c where c.id = collection_id and c.user_id = (select auth.uid()) and c.status = 'pending'))
  with check ((select public.my_role()) in ('admin', 'staff')
         or exists (select 1 from public.dist_collections c where c.id = collection_id and c.user_id = (select auth.uid()) and c.status = 'pending'));
create policy sales_guard on public.dist_collection_slips as restrictive for all to authenticated
  using ((select public.my_role()) is distinct from 'sales' or user_id = (select auth.uid()))
  with check ((select public.my_role()) is distinct from 'sales' or user_id = (select auth.uid()));
revoke all on public.dist_collection_slips from anon, authenticated;
grant select, insert, update, delete on public.dist_collection_slips to authenticated;

-- 4) API gate: the ledger / sign-in rules of migration 52, plus the slip table and the account list
create or replace function public.api_request_guard() returns void
language plpgsql stable security definer set search_path = '' as $$
declare p text; pol public.app_login_policy;
begin
  if auth.uid() is null or public.my_role() is distinct from 'sales' then return; end if;
  p := btrim(coalesce(current_setting('request.path', true), ''), '/');
  if p = any (array['profiles', 'app_brand', 'perf_samples', 'rpc/my_role', 'rpc/my_login_status', 'rpc/mark_email_verified',
                    'rpc/module_access_flag', 'rpc/verify_my_password']) then
    return;
  end if;
  select * into pol from public.app_login_policy where id = 1;
  if found then
    if pol.sales_2fa and coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2' then
      raise exception 'sales_verify_needed' using errcode = '42501', detail = '2fa';
    end if;
    if pol.sales_email and not exists (select 1 from public.login_verifications v join auth.users u on u.id = v.user_id
                                        where v.user_id = auth.uid() and v.email_verified_at is not null and lower(v.email) = lower(u.email)) then
      raise exception 'sales_verify_needed' using errcode = '42501', detail = 'email';
    end if;
    if pol.sales_phone and not exists (select 1 from auth.users u where u.id = auth.uid() and u.phone_confirmed_at is not null) then
      raise exception 'sales_verify_needed' using errcode = '42501', detail = 'phone';
    end if;
  end if;
  if p = any (array[
      'dist_asms', 'dist_parties', 'dist_collections', 'dist_opening', 'dist_sales_reg', 'dist_collection_slips',
      'inv_items', 'inv_orders', 'sales_group_access', 'app_login_policy', 'login_verifications',
      'rpc/sales_party_scope', 'rpc/sales_ledger_balances', 'rpc/sales_ledger_book', 'rpc/sales_deposit_accounts', 'rpc/set_my_name']) then
    return;
  end if;
  raise exception 'sales_not_allowed' using errcode = '42501', detail = p;
end $$;
revoke all on function public.api_request_guard() from public;
grant execute on function public.api_request_guard() to anon, authenticated;

commit;
notify pgrst, 'reload schema';
