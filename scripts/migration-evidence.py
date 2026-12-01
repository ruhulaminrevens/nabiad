#!/usr/bin/env python3
"""Compare database/migrations/ with a read-only catalog snapshot of a database.

  python3 scripts/migration-evidence.py <catalog.json>

<catalog.json> is the JSON value returned by database/evidence/catalog.sql.
For every migration, in manifest order, it reports:
  tables / columns / policies / functions : how many objects the file creates are present
  latest bodies : functions whose LAST definition (in run order) is in this file,
                  and how many match the database body (whitespace ignored)
A present object proves the object exists, not when or from which file it was
applied. A matching body is stronger: the database runs exactly that code.
Nothing is executed against the database.
"""
import hashlib, json, os, re, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if len(sys.argv) != 2:
    sys.exit(__doc__)
cat = json.load(open(sys.argv[1], encoding="utf-8"))
if isinstance(cat, list):
    cat = cat[0]
cat = cat.get("catalog", cat)
T, C, P = set(cat["tables"]), set(cat["columns"]), set(cat["policies"])
F = {}
for f in cat["functions"]:
    F.setdefault(f["n"], set()).add(f["md5"])

manifest = json.load(open(os.path.join(root, "database", "migration-manifest.json"), encoding="utf-8"))
latest, rows = {}, []
for m in sorted(manifest["migrations"], key=lambda m: m["order"]):
    raw = open(os.path.join(root, "database", "migrations", m["file"]), encoding="utf-8").read()
    s = re.sub(r"--[^\n]*", "", raw)
    tabs = {x.lower() for x in re.findall(r"create table (?:if not exists )?(?:public\.)?\"?(\w+)", s, re.I)}
    cols = set()
    for t, body in re.findall(r"alter table (?:only )?(?:if exists )?(?:public\.)?(\w+)(.*?);", s, re.I | re.S):
        cols |= {f"{t.lower()}.{c.lower()}" for c in re.findall(r"add column (?:if not exists )?\"?(\w+)", body, re.I)}
    pols = {f"{t.lower()}:{p}" for p, t in re.findall(r"create policy \"?(\w+)\"?\s+on\s+(?:\w+\.)?(\w+)\b(?!\.)", s, re.I)}
    fns = set()
    for mm in re.finditer(r"^\s*create (?:or replace )?function (?:public\.)?\"?(\w+)\"?\s*\(", raw, re.I | re.M):
        name = mm.group(1).lower()
        fns.add(name)
        rest = raw[mm.end():]
        q = re.search(r"\bas\s+(\$\w*\$)", rest, re.I)
        if q:
            end = rest.find(q.group(1), q.end())
            latest[name] = (m["file"], hashlib.md5(re.sub(r"\s+", "", rest[q.end():end]).encode()).hexdigest())
    rows.append((m, tabs, cols, pols, fns))

print(f"{'file':42} {'status':13} tables  columns policies functions latest-bodies")
for m, tabs, cols, pols, fns in rows:
    mine = [n for n, (f, _) in latest.items() if f == m["file"]]
    same = [n for n in mine if latest[n][1] in F.get(n, ())]
    missing = sorted((tabs - T) | (cols - C) | (pols - P) | (fns - set(F)))
    differ = sorted(set(mine) - set(same))
    print(f"{m['file']:42} {m['status']:13} {len(tabs & T)}/{len(tabs):<5} {len(cols & C)}/{len(cols):<5} "
          f"{len(pols & P)}/{len(pols):<6} {len(fns & set(F))}/{len(fns):<7} {len(same)}/{len(mine)}"
          + (f"  missing={missing}" if missing else "") + (f"  body-differs={differ}" if differ else ""))
