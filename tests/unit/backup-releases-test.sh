#!/usr/bin/env bash
# scripts/backup/releases.sh with a fake gh: one file per release, every createdAt the same (as in the real repo).
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin" "$tmp/rel"
cat > "$tmp/bin/gh" <<'G'
#!/usr/bin/env bash
[ -z "${GH_BROKEN:-}" ] || exit 1
case "$1 $2" in
  "release list") [[ " $* " == *" --exclude-drafts "* ]] || exit 9; ls "$REL" | shuf ;;
  "release delete") rm "$REL/$3" ;;
  "release view") [ -e "$REL/$3" ] ;;
  *) echo "unexpected gh $*" >&2; exit 9 ;;
esac
G
chmod +x "$tmp/bin/gh"; export PATH="$tmp/bin:$PATH" REL="$tmp/rel" BACKUP_REPO=demo/demo
r=scripts/backup/releases.sh
ago() { date -u -d "$1 days ago" +%Y%m%d; }
expect() { [ "$2" = "$3" ] || { echo "FAIL: $1 (expected '$3', got '$2')"; exit 1; }; echo "PASS: $1"; }

first="$($r latest db)"; expect "no backup yet: no previous one" "$first" ""
for d in $(seq 0 60); do touch "$REL/backup-$(ago "$d")-1900"; done
touch "$REL/monthly-$(ago 395)-1900" "$REL/unrelated" "$REL/backup-notes"
for m in 20 50 80 110 140 420 450; do touch "$REL/monthly-$(ago $m)-0100"; done
for w in 0 7 14 21 28 35 42 49; do touch "$REL/storage-$(ago $w)-2000"; done
touch "$REL/storage-monthly-$(ago 200)-2000"
expect "newest database backup" "$($r latest db)" "backup-$(ago 0)-1900"
expect "newest photo backup" "$($r latest storage)" "storage-$(ago 0)-2000"
$r prune db "backup-$(ago 0)-1900" >/dev/null
expect "30 days of daily backups stay" "$(ls "$REL" | grep -c '^backup-[0-9]')" "31"
expect "today's backup stays" "$(ls "$REL/backup-$(ago 0)-1900" | wc -l)" "1"
expect "monthly copies up to 400 days stay, older ones go" "$(ls "$REL" | grep -c '^monthly-')" "6"
expect "other releases are not touched" "$(ls "$REL" | grep -c '^unrelated$\|^backup-notes$')" "2"
expect "photo backups are not touched by the database job" "$(ls "$REL" | grep -c '^storage-')" "9"
$r prune storage "storage-$(ago 0)-2000" >/dev/null
expect "photo backups: 35 days and the monthly copy" "$(ls "$REL" | grep -c '^storage-')" "7"

rm "$REL"/*; for d in 100 101 102 103 104 105 106; do touch "$REL/backup-$(ago $d)-1900"; done
$r prune db "backup-$(ago 100)-1900" >/dev/null
expect "backups stopped long ago: the newest 5 stay" "$(ls "$REL" | wc -l)" "5"
if $r prune db "backup-$(ago 0)-1900" >/dev/null 2>&1; then echo "FAIL: missing new backup not noticed"; exit 1; fi
echo "PASS: a new backup that is not there fails the run"
if GH_BROKEN=1 $r prune db x >/dev/null 2>&1 || GH_BROKEN=1 $r tag db 20270102-0010 >/dev/null 2>&1; then echo "FAIL: an unreachable repo went unnoticed"; exit 1; fi
echo "PASS: an unreachable repo fails"

rm "$REL"/*; touch "$REL/monthly-20261201-0847"
expect "same month: a daily backup" "$($r tag db 20261231-1900)" "backup-20261231-1900"
expect "first run of a month is the monthly copy, also on the 2nd" "$($r tag db 20270102-0010)" "monthly-20270102-0010"
expect "photos: first run of a month" "$($r tag storage 20270103-2000)" "storage-monthly-20270103-2000"
