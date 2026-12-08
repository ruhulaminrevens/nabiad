#!/usr/bin/env bash
# Nabiad: remove Sales deposit slip files that no slip row points to any more (v6.259).
# A file under cheque-photos/slips/<collection>/ becomes unused when a Pending collection is deleted (its slip row goes
# with it), when the photo is replaced on Edit, or when an upload worked but the slip row was never written.
# Runs in offsite-storage-backup.yml right AFTER the encrypted copy is stored, so every removed file is still in that
# week's off-site backup. Only files older than MIN_AGE_DAYS are touched (an upload in progress is never removed).
#
# Required env:
#   DATABASE_URL           Postgres URL (reads public.dist_collection_slips.path only)
#   S3_ENDPOINT / S3_REGION / AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY   Supabase Storage S3 access keys
# Optional env:
#   BUCKET                 default cheque-photos
#   MIN_AGE_DAYS           default 2
#   MAX_DELETE             stop without deleting when more files than this look unused (default 200)
#   DRY_RUN=1              list only
#   AWS_BIN / PSQL_BIN     binaries (tests use shims)
set -Eeuo pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"
: "${S3_ENDPOINT:?S3_ENDPOINT is required}"
: "${S3_REGION:?S3_REGION is required}"
BUCKET="${BUCKET:-cheque-photos}"
MIN_AGE_DAYS="${MIN_AGE_DAYS:-2}"
MAX_DELETE="${MAX_DELETE:-200}"
AWS_BIN="${AWS_BIN:-aws}"
PSQL_BIN="${PSQL_BIN:-psql}"
export AWS_DEFAULT_REGION="$S3_REGION"
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required

WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT

# 1) every path a slip row still uses (any failure stops the script before anything is deleted)
"$PSQL_BIN" "$DATABASE_URL" -v ON_ERROR_STOP=1 -Atc "select path from public.dist_collection_slips where path is not null" > "$WORK/keep.raw"
sort -u "$WORK/keep.raw" > "$WORK/keep"

# 2) every slip file with its date ("YYYY-MM-DD HH:MM:SS size key")
"$AWS_BIN" s3 ls "s3://$BUCKET/slips/" --recursive --endpoint-url "$S3_ENDPOINT" > "$WORK/ls"
cutoff="$(date -u -d "-$MIN_AGE_DAYS days" +%Y-%m-%d)"
awk -v c="$cutoff" '$4 ~ /^slips\/[0-9a-f-]+\/[A-Za-z0-9._-]+$/ && $1 < c { print $4 }' "$WORK/ls" | sort -u > "$WORK/old"
comm -23 "$WORK/old" "$WORK/keep" > "$WORK/unused"

total="$(grep -c . "$WORK/ls" || true)"; n="$(grep -c . "$WORK/unused" || true)"
echo "==> slip files: $total, in use: $(grep -c . "$WORK/keep" || true), unused and older than $MIN_AGE_DAYS days: $n"
[ "$n" -eq 0 ] && exit 0
if [ "$n" -gt "$MAX_DELETE" ]; then
  echo "!! $n unused slip files is more than MAX_DELETE=$MAX_DELETE; nothing deleted. Check, then run again with a higher MAX_DELETE." >&2
  exit 3
fi
while read -r key; do
  if [ "${DRY_RUN:-}" = "1" ]; then echo "would delete $key"; continue; fi
  "$AWS_BIN" s3 rm "s3://$BUCKET/$key" --endpoint-url "$S3_ENDPOINT" --only-show-errors
  echo "deleted $key"
done < "$WORK/unused"
