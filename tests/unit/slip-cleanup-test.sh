#!/usr/bin/env bash
# v6.259: scripts/backup/slip-cleanup.sh against fake psql / aws (no network). bash tests/unit/slip-cleanup-test.sh
set -Eeuo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
old="$(date -u -d '-10 days' +%Y-%m-%d)"; new="$(date -u +%Y-%m-%d)"
A=11111111-1111-1111-1111-111111111111; B=22222222-2222-2222-2222-222222222222
printf 'slips/%s/keep1.jpg\n' "$A" > "$T/keep"
cat > "$T/ls" <<L
$old 10:00:00 100 slips/$A/keep1.jpg
$old 10:00:00 100 slips/$A/replaced.jpg
$old 10:00:00 100 slips/$B/deleted-col.jpg
$new 10:00:00 100 slips/$B/just-uploaded.jpg
L
cat > "$T/psql" <<S
#!/usr/bin/env bash
[ "\${PSQL_FAIL:-}" = 1 ] && exit 1; cat "$T/keep"
S
cat > "$T/aws" <<S
#!/usr/bin/env bash
case "\$2" in ls) cat "$T/ls" ;; rm) echo "\$3" >> "$T/rm" ;; esac
S
chmod +x "$T/psql" "$T/aws"
run() { env DATABASE_URL=x S3_ENDPOINT=x S3_REGION=x AWS_BIN="$T/aws" PSQL_BIN="$T/psql" "$@" bash "$ROOT/scripts/backup/slip-cleanup.sh"; }
fail() { echo "FAIL $1"; exit 1; }
: > "$T/rm"; run DRY_RUN=1 > "$T/out"; [ ! -s "$T/rm" ] && grep -q "would delete slips/$A/replaced.jpg" "$T/out" || fail "dry run deletes nothing"; echo "ok   dry run lists, deletes nothing"
: > "$T/rm"; run > /dev/null
diff <(sort "$T/rm") <(printf 's3://cheque-photos/slips/%s/replaced.jpg\ns3://cheque-photos/slips/%s/deleted-col.jpg\n' "$A" "$B" | sort) >/dev/null || { cat "$T/rm"; fail "only unused old files deleted"; }
echo "ok   removes the replaced photo and the file of a deleted collection; keeps the used file and today's upload"
: > "$T/rm"; if run MAX_DELETE=1 > /dev/null 2>&1; then fail "MAX_DELETE stops"; fi; [ ! -s "$T/rm" ] || fail "MAX_DELETE deleted"; echo "ok   more unused files than MAX_DELETE: stops, deletes nothing"
: > "$T/rm"; if run PSQL_FAIL=1 > /dev/null 2>&1; then fail "db error stops"; fi; [ ! -s "$T/rm" ] || fail "db error deleted"; echo "ok   database read fails: stops, deletes nothing"
echo; echo "all slip cleanup checks passed"
