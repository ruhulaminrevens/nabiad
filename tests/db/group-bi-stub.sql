-- Minimal Tally tables plus the change signature from schema_tally_snapshot_skip_unchanged.sql, for the group BI checks. Test databases only.
create table public.tally_vouchers (company text, guid text, vdate date, vtype text, vno text, narration text, amount numeric, entries jsonb,
  cancelled boolean not null default false, deleted boolean not null default false, synced_at timestamptz not null default now(), primary key (company, guid));
create table public.tally_sync_runs (id bigserial primary key, company text, kind text, started_at timestamptz, finished_at timestamptz, ok boolean, error text);
create table public.tally_ledgers (company text, name text, parent text, primary key (company, name));
create table public.tally_refresh_state (job text primary key, sig text not null, computed_at timestamptz not null, checked_at timestamptz not null, skipped bigint not null default 0);
create function public.tally_input_sig() returns text language sql stable as $$
  select string_agg(concat_ws(':', c.relname, pg_relation_filenode(c.oid), pg_stat_get_tuples_inserted(c.oid) + pg_stat_get_xact_tuples_inserted(c.oid),
           pg_stat_get_tuples_updated(c.oid) + pg_stat_get_xact_tuples_updated(c.oid), pg_stat_get_tuples_deleted(c.oid) + pg_stat_get_xact_tuples_deleted(c.oid)), '|' order by c.relname)
    from pg_class c where c.oid in ('public.tally_vouchers'::regclass, 'public.tally_ledgers'::regclass) $$;
insert into public.tally_ledgers values
  ('Depo', 'Sales', 'Sales Accounts'), ('Depo', 'Purchase', 'Purchase Accounts'), ('Depo', 'Salary', 'Indirect Expenses'),
  ('Depo', 'Cash', 'Cash-in-hand'), ('Depo', 'Party A', 'Area 1'), ('Depo', 'Van rent', 'Area All Expenses'),
  ('Depo', 'Prepaid', 'Misc. Expenses (ASSET)'), ('Depo', 'Supplier', 'Sundry Creditors');
-- negative amount = debit, positive = credit (as the Bridge stores Tally entries)
insert into public.tally_vouchers (company, guid, vdate, vtype, amount, entries, cancelled, deleted) values
  ('Depo', 's1', '2026-10-05', 'Sales',    1000, '[{"ledger":"Party A","amount":-1000},{"ledger":"Sales","amount":1000}]', false, false),
  ('Depo', 's2', '2026-11-03', 'Sales',     500, '[{"ledger":"Party A","amount":-500},{"ledger":"Sales","amount":500}]', false, false),
  ('Depo', 's3', '2026-11-04', 'Sales',     999, '[{"ledger":"Party A","amount":-999},{"ledger":"Sales","amount":999}]', true, false),
  ('Depo', 's4', '2026-11-04', 'Sales',     777, '[{"ledger":"Party A","amount":-777},{"ledger":"Sales","amount":777}]', false, true),
  ('Depo', 'p1', '2026-11-02', 'Purchase',  600, '[{"ledger":"Purchase","amount":-600},{"ledger":"Supplier","amount":600}]', false, false),
  ('Depo', 'e1', '2026-11-06', 'Payment',   200, '[{"ledger":"Salary","amount":-200},{"ledger":"Cash","amount":200}]', false, false),
  ('Depo', 'e2', '2026-11-07', 'Payment',    50, '[{"ledger":"Van rent","amount":-50},{"ledger":"Cash","amount":50}]', false, false),
  ('Depo', 'e3', '2026-11-08', 'Journal',    30, '[{"ledger":"Prepaid","amount":-30},{"ledger":"Cash","amount":30}]', false, false),
  ('Depo', 'r1', '2026-11-09', 'Receipt',   400, '[{"ledger":"Cash","amount":-400},{"ledger":"Party A","amount":400}]', false, false),
  ('Depo', 'o1', '2026-11-10', 'Sales Order', 5000, '[{"ledger":"Party A","amount":-5000},{"ledger":"Sales","amount":5000}]', false, false);
insert into public.tally_sync_runs (company, kind, started_at, finished_at, ok, error) values
  ('Depo', 'daybook', '2026-11-30 18:00+00', '2026-11-30 18:01+00', true, null),
  ('Depo', 'daybook', '2026-12-01 18:00+00', '2026-12-01 18:00+00', false, 'Tally did not answer');
