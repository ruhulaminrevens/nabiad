-- Minimal stand-ins for the tables schema_cashbank_reconcile.sql reads and writes. Test databases only.
create table public.profiles (id uuid primary key, name text, role text, active boolean default true);
create table public.accounts (code text primary key, daily boolean default true, status text default 'Active');
create table public.balances (date date, code text, total numeric, block numeric default 0, primary key (date, code));
create table public.balance_drafts (date date primary key, data jsonb, updated_by text, updated_at timestamptz);
create table public.cash_tally_vouchers (date date not null, type text not null, ref text not null, ledger text not null,
  amount numeric(16,2) not null, report_ledger text, cashbook_edit jsonb, primary key (date, type, ref));
create table public.cashbook_ledgers (id bigserial primary key, name text, kind text, cat_r text, cat_p text, bank_code text,
  active boolean not null default true, created_by text, updated_at timestamptz default now(), created_at timestamptz default now());
create unique index on public.cashbook_ledgers (lower(name));
create table public.audit_log (id bigserial primary key, user_name text, tbl text, action text, row_key text, old jsonb, new jsonb);
create table public.tally_vouchers (company text, guid text, vdate date, vtype text, vno text, narration text, amount numeric,
  entries jsonb, counter_company text, cancelled boolean default false, deleted boolean default false, primary key (company, guid));
create table public.tally_ledgers (company text, name text, parent text);
