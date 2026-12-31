#!/usr/bin/env bash
# Finds and prunes the backup releases of the private backup repo. Used by both off-site workflows.
#   releases.sh latest <db|storage>          newest backup's tag (nothing when there is none)
#   releases.sh tag    <db|storage> <stamp>  tag for a new backup: the month's first one is the monthly copy
#   releases.sh prune  <db|storage> <tag>    delete old backups; <tag> = the one just uploaded, must still be there
# Needs BACKUP_REPO and gh (GH_TOKEN).
#
# Age comes from the stamp in the tag (YYYYMMDD-HHMM). Never use GitHub's createdAt: for a release it is the date of
# the commit under the tag, and the backup repo has one commit, so all releases look equally old. That deleted every
# daily backup, the new one included, from 2026-12-23 on. The newest KEEP_MIN of each kind stay whatever their age.
set -euo pipefail
: "${BACKUP_REPO:?BACKUP_REPO is required}"
cmd="${1:?latest|tag|prune}"; kind="${2:?db|storage}"
KEEP_MIN="${KEEP_MIN:-5}"
case "$kind" in
  db)      often=backup;  days=30; monthly=monthly ;;
  storage) often=storage; days=35; monthly=storage-monthly ;;
  *) echo "releases.sh: bad kind $kind" >&2; exit 2 ;;
esac
STAMP_RE='[0-9]{8}-[0-9]{4}'

all="$(gh release list -R "$BACKUP_REPO" -L 1000 --exclude-drafts --json tagName -q '.[].tagName')"
# drafts are uploads that never finished. newest first; other releases are never looked at
tags() { printf '%s\n' "$all" | grep -E "^($1)-$STAMP_RE\$" | sed -E "s/^(.*)-($STAMP_RE)\$/\2 \1/" | sort -r | sed -E 's/^([^ ]+) (.*)$/\2-\1/' || true; }

prune_family() {   # name, days
  local n=0 tag day age
  while read -r tag; do
    [ -n "$tag" ] || continue
    n=$((n + 1)); [ "$n" -gt "$KEEP_MIN" ] || continue
    day="$(printf '%s' "$tag" | sed -E "s/^.*-([0-9]{8})-[0-9]{4}\$/\1/")"
    age=$(( ($(date -u +%s) - $(date -u -d "$day" +%s)) / 86400 ))
    if [ "$age" -gt "$2" ]; then
      echo "deleting $tag ($age days old)"
      gh release delete "$tag" -R "$BACKUP_REPO" --cleanup-tag -y || echo "::warning::could not delete $tag"
    fi
  done < <(tags "$1")
}

case "$cmd" in
  latest) tags "$often|$monthly" | sed -n 1p ;;
  tag)
    stamp="${3:?stamp}"
    [[ "$stamp" =~ ^$STAMP_RE$ ]] || { echo "releases.sh: bad stamp $stamp" >&2; exit 2; }
    # by month, not by day: a run that starts late can jump over the 1st
    if tags "$monthly" | grep "^$monthly-${stamp:0:6}" >/dev/null; then echo "$often-$stamp"; else echo "$monthly-$stamp"; fi ;;
  prune)
    new="${3:?tag just uploaded}"
    prune_family "$often" "$days"
    prune_family "$monthly" 400
    gh release view "$new" -R "$BACKUP_REPO" --json tagName -q .tagName >/dev/null || { echo "FAIL: the new backup $new is not in the backup repo" >&2; exit 5; }
    echo "kept: $new" ;;
  *) echo "releases.sh: bad command $cmd" >&2; exit 2 ;;
esac
