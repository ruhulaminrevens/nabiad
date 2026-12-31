#!/usr/bin/env bash
# Runs scripts/backup/offsite-backup.sh against a throw-away database (made-up rows) and restores the result.
#   PGHOST=... PGPORT=... PGUSER=... tests/db/offsite-backup-test.sh
# age is replaced by a stub that copies its input, so no key is needed.
set -euo pipefail
cd "$(dirname "$0")/../.."
src="nabiad_test_off_$$"; dst="nabiad_test_offr_$$"; tmp="$(mktemp -d)"
trap 'dropdb --if-exists "$src"; dropdb --if-exists "$dst"; rm -rf "$tmp"' EXIT
createdb "$src"; createdb "$dst"
mkdir "$tmp/bin" "$tmp/x"
printf '#!/usr/bin/env bash\nout=""; while [ $# -gt 0 ]; do [ "$1" = "-o" ] && out="$2"; shift; done; cat > "$out"\n' > "$tmp/bin/age"; chmod +x "$tmp/bin/age"
export PATH="$tmp/bin:$PATH" DATABASE_URL="postgresql:///$src" AGE_RECIPIENT="age1stub" SKIP_AUTH=1 OUT_DIR="$tmp/out" MIN_DUMP_BYTES=1000
export PGOPTIONS="-c client_min_messages=warning"
expect() { [ "$2" = "$3" ] || { echo "FAIL: $1 (expected '$3', got '$2')"; exit 1; }; echo "PASS: $1"; }

psql -q -v ON_ERROR_STOP=1 -d "$src" <<'SQL'
create table accounts (id int primary key, name text);  insert into accounts values (1, 'Demo bank');
create table balances (id int primary key, amount numeric);  insert into balances select g, g from generate_series(1, 30) g;
create table profiles (id int primary key);  insert into profiles values (1);
create table backups (id bigserial primary key, at timestamptz not null default now(), kind text not null default 'auto', size_rows int, data jsonb);
alter table backups enable row level security;
create policy backups_read on backups for select using (true);
insert into backups (kind, size_rows, data) values ('pre2026-purge', 2, '{"note":"a \"quoted\", comma\nand বাংলা"}'), ('manual', 1, '{"a":"DAILY-COPY"}'), ('auto', 1, '{"a":"DAILY-COPY"}');
create table filler1 (id int primary key); create table filler2 (id int primary key); create table filler3 (id int primary key);
SQL
STAMP=t1 bash scripts/backup/offsite-backup.sh >/dev/null
tar -C "$tmp/x" -xf "$tmp/out/nabiad-t1.tar.age"
expect "the encrypted file holds the archive rows" "$(ls "$tmp/x" | tr '\n' ' ')" "backups-kept.csv.gz manifest.json public.dump "
gunzip "$tmp/x/backups-kept.csv.gz"
expect "no daily or manual copy in the dump" "$(pg_restore -f - "$tmp/x/public.dump" | grep -c DAILY-COPY || true)" "0"
expect "no daily or manual copy in the archive file" "$(grep -c DAILY-COPY "$tmp/x/backups-kept.csv" || true)" "0"
expect "the manifest still counts the table" "$(python3 -c "import json,sys;print(json.load(open(sys.argv[1]))['tables']['backups'])" "$tmp/x/manifest.json")" "3"

# the restore steps of scripts/backup/README.md
# (a client newer than this test server sends one setting the server does not know; any other error fails the test)
pg_restore -d "$dst" --no-owner --no-privileges --clean --if-exists "$tmp/x/public.dump" 2> "$tmp/err" || true
expect "restore without errors" "$(grep 'error:' "$tmp/err" | grep -vc 'unrecognized configuration parameter "transaction_timeout"' || true)" "0"
expect "restored: other tables have their rows" "$(psql -XAt -d "$dst" -c 'select count(*) from balances')" "30"
expect "restored: backups table is there, empty, with its rule" "$(psql -XAt -d "$dst" -c "select (select count(*) from backups), (select count(*) from pg_policies where tablename = 'backups')")" "0|1"
psql -X -q -v ON_ERROR_STOP=1 -d "$dst" -c "\\copy backups (id, at, kind, size_rows, data) from '$tmp/x/backups-kept.csv' with (format csv, header)"
q="select md5(string_agg(b::text, '|' order by id)) from backups b where kind = 'pre2026-purge'"
expect "restored: the archive row is identical" "$(psql -XAt -d "$dst" -c "$q")" "$(psql -XAt -d "$src" -c "$q")"
expect "restored: a new backup gets a free id" "$(psql -XAtq -d "$dst" -c "insert into backups default values returning id")" "4"

# the database refuses only the question whether the table exists: no green backup without the archive rows
mkdir "$tmp/bad"; real="$(command -v psql)"
printf '#!/usr/bin/env bash\ncase "$*" in *"public.backups\x27) is not null"*) if [ ! -e "%s" ]; then touch "%s"; exit 2; fi;; esac\nexec "%s" "$@"\n' "$tmp/hit" "$tmp/hit" "$real" > "$tmp/bad/psql"; chmod +x "$tmp/bad/psql"
if PATH="$tmp/bad:$PATH" OUT_DIR="$tmp/out4" STAMP=t4 bash scripts/backup/offsite-backup.sh >/dev/null 2>&1; then echo "FAIL: a failed table check gave a green backup"; exit 1; fi
[ -e "$tmp/hit" ] || { echo "FAIL: the stub was not used"; exit 1; }
echo "PASS: a failed table check stops the backup"

# next night: older daily copies pruned is not an alarm; a missing table is
psql -q -d "$src" -c "delete from backups where kind = 'auto'"
PREV_MANIFEST="$tmp/out/manifest.json" MIN_ROWS_FLOOR=1 OUT_DIR="$tmp/out2" STAMP=t2 bash scripts/backup/offsite-backup.sh >/dev/null
echo "PASS: pruned copies are not an alarm"
psql -q -d "$src" -c "drop table backups"
if PREV_MANIFEST="$tmp/out/manifest.json" MIN_ROWS_FLOOR=1 OUT_DIR="$tmp/out3" STAMP=t3 bash scripts/backup/offsite-backup.sh >/dev/null 2>&1; then echo "FAIL: missing backups table not noticed"; exit 1; fi
echo "PASS: a missing backups table is an alarm"
