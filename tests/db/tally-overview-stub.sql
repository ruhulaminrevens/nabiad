-- Tables read by tally_overview_compute, with only the columns it uses (throw-away database for tally-overview-fast-test.sql).
create table public.tally_vouchers (company text, guid text, vdate date, vtype text, cancelled boolean default false, deleted boolean default false);
create table public.tally_ledgers (company text, name text);
create table public.tally_snapshot (key text primary key, data jsonb not null, refreshed_at timestamptz not null default now());
