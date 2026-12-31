#!/usr/bin/env bash
# Apply the Distribution posting migrations to a throw-away database and run the SQL checks.
#   PGHOST=... PGPORT=... PGUSER=... tests/db/run.sh
set -euo pipefail
export PGOPTIONS="-c client_min_messages=warning"
cd "$(dirname "$0")/../.."
db="nabiad_test_$$"
createdb "$db"
trap 'dropdb --if-exists "$db"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/supabase-stub.sql
for f in schema_distribution_posting_queue schema_distribution_posting_automatic schema_distribution_posting_review schema_distribution_posting_cancel; do
  psql -q -v ON_ERROR_STOP=1 -d "$db" -f "database/migrations/$f.sql"
done
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_distribution_posting_cancel.sql  # applying twice must also work
# The posted-collection lock is applied before the cancel and correction checks, so they prove both flows still work with it.
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_distribution_posted_lock.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/distribution-posting-cancel-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_distribution_posting_correction_auto.sql
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_distribution_posting_correction_auto.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/distribution-posting-correction-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_distribution_posted_lock.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/distribution-posted-lock-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Tally summary refresh: skip the recompute when the Tally tables did not change
psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/tally-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_tally_snapshot_skip_unchanged.sql
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_tally_snapshot_skip_unchanged.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/tally-snapshot-skip-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# P1b: wait until a sync has settled before recomputing
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_tally_refresh_settle.sql
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_tally_refresh_settle.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/tally-refresh-settle-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Admin "view as user" audit function (own throw-away database)
db2="nabiad_test_va_$$"
createdb "$db2"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db2" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db2" -f tests/db/view-as-audit-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Sales Person scope (own throw-away database)
db3="nabiad_test_sales_$$"
createdb "$db3"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db3" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db3" -f tests/db/sales-scope-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Sales login role: row guard + API gate (own throw-away database)
db3b="nabiad_test_salesrole_$$"
createdb "$db3b"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db3b"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db3b" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db3b" -f tests/db/sales-role-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping'
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db3b" -f tests/db/sales-phase2-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping'
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db3b" -f tests/db/sales-entry-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping'
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db3b" -f tests/db/party-request-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping'
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db3b" -f tests/db/db-slim-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping'
dropdb --if-exists "$db3b"
# Speed samples recorded by the app (perf_samples)
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_perf_samples.sql
psql -q -v ON_ERROR_STOP=1 -d "$db" -f database/migrations/schema_perf_samples.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db" -f tests/db/perf-samples-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Group Finance Command Center BI from the Tally mirror (own throw-away database)
db4="nabiad_test_bi_$$"
createdb "$db4"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db4"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/supabase-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/group-bi-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_bi.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_bi.sql  # applying twice must also work
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_pl.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_pl.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/group-bi-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/group-pl-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_ledger_balances.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_ledger_balances.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/tally-ledger-balances-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Company-wise ROI (the Admin's ledger list must survive a second run)
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_roi.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/group-roi-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_roi.sql  # applying twice must also work
psql -q -v ON_ERROR_STOP=1 -d "$db4" -c "do \$\$ begin if exists (select 1 from public.tally_roi_rules where name = 'ROI Interest Exp.') or not exists (select 1 from public.tally_roi_rules where company = 'ROI Co') then raise exception 'FAIL: second run changed the Admin list'; end if; end \$\$"
# Boss page: day/week figures and customer balance (same database)
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_pulse.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_group_pulse.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/group-pulse-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Live Tally sync: rename by GUID, prune, one-month refresh (same database)
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_live_sync.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_live_sync.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/tally-live-sync-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Company names, the live mark and the one-off removal of the second Cash & Bank copy (same database)
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_company_names.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_company_names.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/tally-company-names-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
one="database/migrations/schema_tally_one_cash_bank.sql"
must_stop() { if psql -q -v ON_ERROR_STOP=1 -d "$db4" -f "$one" >/dev/null 2>&1; then echo "FAIL: $1"; exit 1; fi; [ "$(psql -qtA -d "$db4" -c "select count(*) > 0 from tally_vouchers where company = 'NABIAD-CASH & BANK'")" = t ] || { echo "FAIL: $1 (rows changed)"; exit 1; }; echo "NOTICE:  PASS: $1"; }
psql -q -d "$db4" -c "update tally_refresh_state set checked_at = now() - interval '2 hours' where job = 'names'"
must_stop "the copy stays while an old Bridge still reads it"
psql -q -d "$db4" -c "update tally_refresh_state set checked_at = now() where job = 'names'; insert into tally_vouchers (company, guid, vdate, vtype, amount, entries) values ('NABIAD-CASH & BANK', 'only-here', '2026-11-03', 'Receipt', 1, '[]')"
must_stop "the copy stays while one voucher has no twin"
psql -q -d "$db4" -c "delete from tally_vouchers where guid = 'only-here'"
psql -q -d "$db4" -c "insert into tally_stock (company, as_of, value) values ('NABIAD-CASH & BANK', '2020-01-31', 1)"
must_stop "the copy stays while a stock value has no twin"
psql -q -d "$db4" -c "update tally_stock set company = 'Depo' where company = 'NABIAD-CASH & BANK' and as_of = '2020-01-31'"
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f "$one"
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f "$one"  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/tally-one-cash-bank-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Unchanged vouchers are not written again; "last synced" follows the sync runs (same database)
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_voucher_skip_same.sql
psql -q -v ON_ERROR_STOP=1 -d "$db4" -f database/migrations/schema_tally_voucher_skip_same.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db4" -f tests/db/tally-voucher-skip-same-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Cash & Bank mirror posting (own throw-away database, all Distribution posting migrations first)
db5="nabiad_test_cb_$$"
createdb "$db5"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db4"; dropdb --if-exists "$db5"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db5" -f tests/db/supabase-stub.sql
for f in schema_distribution_posting_queue schema_distribution_posting_automatic schema_distribution_posting_review schema_distribution_posting_cancel schema_distribution_posting_correction_auto schema_distribution_posted_lock schema_cashbank_collection_posting schema_cashbank_collection_posting; do
  psql -q -v ON_ERROR_STOP=1 -d "$db5" -f "database/migrations/$f.sql"  # the last file twice: applying twice must also work
done
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db5" -f tests/db/cashbank-posting-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Cash & Bank Tally <-> app reconcile (own throw-away database)
db6="nabiad_test_recon_$$"
createdb "$db6"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db4"; dropdb --if-exists "$db5"; dropdb --if-exists "$db6"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db6" -f tests/db/supabase-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db6" -f tests/db/reconcile-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db6" -f tests/db/cashbank-reconcile-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Cash Book ledger list from Tally + inter-company map (same database, after the reconcile checks)
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db6" -f tests/db/cashbook-ledger-tally-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Inter-company reconcile v2: speed, group links, narration-aware matching (same database)
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db6" -f tests/db/ic-reconcile-v2-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Bank Closing drafts kept up to date from Tally (same database)
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db6" -f tests/db/bank-draft-refresh-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Security hardening v1 (own throw-away database)
db7="nabiad_test_sec_$$"
createdb "$db7"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db4"; dropdb --if-exists "$db5"; dropdb --if-exists "$db6"; dropdb --if-exists "$db7"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db7" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db7" -f tests/db/security-hardening-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Phase G: TallyPrime posting reliability hardening (own throw-away database, double-apply + state transitions + starvation)
db8="nabiad_test_rel_$$"
createdb "$db8"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db4"; dropdb --if-exists "$db5"; dropdb --if-exists "$db6"; dropdb --if-exists "$db7"; dropdb --if-exists "$db8"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db8" -f tests/db/supabase-stub.sql
for f in schema_distribution_posting_queue schema_distribution_posting_automatic schema_distribution_posting_review schema_distribution_posting_cancel schema_distribution_posting_correction_auto schema_distribution_posted_lock schema_cashbank_collection_posting schema_tally_posting_reliability_v1 schema_tally_posting_reliability_v1; do
  psql -q -v ON_ERROR_STOP=1 -d "$db8" -f "database/migrations/$f.sql"
done
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db8" -f tests/db/tally-posting-reliability-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# New party ledger mapping, never-sent edit / re-approve / delete (same database, after the Phase G checks)
psql -q -v ON_ERROR_STOP=1 -d "$db8" -c "create table if not exists public.tally_ledgers (company text, name text, parent text, primary key (company, name))"
psql -q -v ON_ERROR_STOP=1 -d "$db8" -f database/migrations/schema_distribution_party_ledger_map.sql
psql -q -v ON_ERROR_STOP=1 -d "$db8" -f database/migrations/schema_distribution_party_ledger_map.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db8" -f tests/db/party-ledger-map-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
# Faster Cash & Bank work list: compared with the function it replaces (same database, last: it empties the queues)
sed -n '/^create or replace function public.list_cashbank_posting_work()/,/^\$\$;/p' database/migrations/schema_tally_posting_reliability_v1.sql \
  | sed 's/public.list_cashbank_posting_work()/public.old_cashbank_work()/' | psql -q -v ON_ERROR_STOP=1 -d "$db8"
psql -q -v ON_ERROR_STOP=1 -d "$db8" -f database/migrations/schema_cashbank_work_fast.sql
psql -q -v ON_ERROR_STOP=1 -d "$db8" -f database/migrations/schema_cashbank_work_fast.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db8" -f tests/db/cashbank-work-fast-test.sql 2>&1 | sed 's/^psql:[^ ]* //'


# App brand (own throw-away database)
db9="nabiad_test_brand_$$"
createdb "$db9"
trap 'dropdb --if-exists "$db"; dropdb --if-exists "$db2"; dropdb --if-exists "$db3"; dropdb --if-exists "$db4"; dropdb --if-exists "$db5"; dropdb --if-exists "$db6"; dropdb --if-exists "$db7"; dropdb --if-exists "$db8"; dropdb --if-exists "$db9"' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db9" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db9" -f tests/db/app-brand-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# RAR-AI bot chat: private per user (own throw-away database)
db10="nabiad_test_bot_$$"
createdb "$db10"
trap 'for d in "$db" "$db2" "$db3" "$db4" "$db5" "$db6" "$db7" "$db8" "$db9" "$db10"; do dropdb --if-exists "$d"; done' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db10" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db10" -f tests/db/bot-chat-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping\|already exists, skipping'

# Tally Dashboard Overview with filters: lifetime counts from the snapshot (own throw-away database)
db11="nabiad_test_tov_$$"
createdb "$db11"
trap 'for d in "$db" "$db2" "$db3" "$db4" "$db5" "$db6" "$db7" "$db8" "$db9" "$db10" "$db11"; do dropdb --if-exists "$d"; done' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db11" -f tests/db/supabase-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db11" -f tests/db/tally-overview-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db11" -f database/migrations/schema_tally_overview_fast.sql
psql -q -v ON_ERROR_STOP=1 -d "$db11" -f database/migrations/schema_tally_overview_fast.sql  # applying twice must also work
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db11" -f tests/db/tally-overview-fast-test.sql 2>&1 | sed 's/^psql:[^ ]* //'

# Registration: a visitor asks for a login, the Admin approves (own throw-away database)
db12="nabiad_test_areq_$$"
createdb "$db12"
trap 'for d in "$db" "$db2" "$db3" "$db4" "$db5" "$db6" "$db7" "$db8" "$db9" "$db10" "$db11" "$db12"; do dropdb --if-exists "$d"; done' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db12" -f tests/db/supabase-stub.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db12" -f tests/db/account-requests-test.sql 2>&1 | sed 's/^psql:[^ ]* //' | grep -v 'does not exist, skipping\|already exists, skipping'

# Tally history archive: compact, exact, repeatable (own throw-away database)
db13="nabiad_test_arc_$$"
createdb "$db13"
trap 'for d in "$db" "$db2" "$db3" "$db4" "$db5" "$db6" "$db7" "$db8" "$db9" "$db10" "$db11" "$db12" "$db13"; do dropdb --if-exists "$d"; done' EXIT
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f tests/db/supabase-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f tests/db/group-bi-stub.sql
psql -q -v ON_ERROR_STOP=1 -d "$db13" -c "create table public.tally_snapshot (key text primary key, data jsonb not null, refreshed_at timestamptz not null default now())"
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f database/migrations/schema_group_bi.sql
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f database/migrations/schema_group_pl.sql
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f database/migrations/schema_tally_archive.sql
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f database/migrations/schema_tally_archive.sql  # applying twice must also work
psql -q -v ON_ERROR_STOP=1 -d "$db13" -f database/migrations/schema_tally_archive_check_pl.sql
PGOPTIONS="-c client_min_messages=notice" psql -q -v ON_ERROR_STOP=1 -d "$db13" -f tests/db/tally-archive-test.sql 2>&1 | sed 's/^psql:[^ ]* //'
