#!/usr/bin/env python3
"""Verify database/migrations/*.sql against the SHA-256 checksums recorded in
database/migration-manifest.json.

A migration file must not change after it is listed: a changed file no longer
matches what production ran. To change behaviour, add a new migration file.
Exit 1 if a checksum is missing or differs.

  python3 scripts/check-migrations.py           check (CI)
  python3 scripts/check-migrations.py --print   print each file's SHA-256
"""
import hashlib, json, os, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MIG = os.path.join(root, "database", "migrations")
manifest = json.load(open(os.path.join(root, "database", "migration-manifest.json"), encoding="utf-8"))


def sha256(name):
    with open(os.path.join(MIG, name), "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


if "--print" in sys.argv:
    for m in manifest["migrations"]:
        print(sha256(m["file"]), m["file"])
    sys.exit(0)

errors = []
for m in manifest["migrations"]:
    want = m.get("sha256")
    if not want:
        errors.append(f"{m['file']}: no sha256 in migration-manifest.json")
    elif not os.path.exists(os.path.join(MIG, m["file"])):
        errors.append(f"{m['file']}: listed but missing")  # check-backup-tables.py reports this too
    elif sha256(m["file"]) != want:
        errors.append(f"{m['file']}: content changed (sha256 differs). Add a new migration instead of editing an old one.")

if errors:
    print("\n".join("FAIL: " + e for e in errors))
    sys.exit(1)
print(f"ok: {len(manifest['migrations'])} migration files match their recorded SHA-256")
