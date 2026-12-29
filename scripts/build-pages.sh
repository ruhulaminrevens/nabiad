#!/usr/bin/env bash
# Builds the GitHub Pages site into _site/ with only the files the live app serves (S2, decision D-REPO-01).
# Everything else in the repository (database/, docs/, tests/, tools/, scripts/, .rar-ai/, agent files) is left out.
# Used by .github/workflows/pages.yml; run it locally with: bash scripts/build-pages.sh && ls -R _site
set -euo pipefail
cd "$(dirname "$0")/.."
OUT="${1:-_site}"
FILES=(index.html sw.js config.js manifest.json CNAME .nojekyll favicon.ico apple-touch-icon.png history.enc)
DIRS=(src assets vendor)
rm -rf "$OUT"; mkdir -p "$OUT"
for f in "${FILES[@]}"; do cp -p "$f" "$OUT/"; done
for d in "${DIRS[@]}"; do cp -pR "$d" "$OUT/"; done

fail=0
# 1. every script, stylesheet and icon index.html names must be in the site
for u in $(grep -oE '(src|href)="[^"#:]+"' index.html | sed -E 's/^(src|href)="//; s/"$//; s/\?.*$//' | sort -u); do
  [ -e "$OUT/$u" ] || { echo "missing (index.html): $u"; fail=1; }
done
# 2. every file the service worker caches on install must be in the site
for u in $(sed -n '/^const CORE = \[/,/^\];/p' sw.js | grep -oE '"[^"]+\.(js|css|json|svg|png|woff2)"' | tr -d '"'); do
  [ -e "$OUT/$u" ] || { echo "missing (sw.js CORE): $u"; fail=1; }
done
# 3. every vendor script and data file the app loads on demand must be in the site
for u in $(grep -ohE '"(vendor/[^"]+|history\.enc)"' src/*.js | tr -d '"' | sort -u); do
  [ -e "$OUT/$u" ] || { echo "missing (src loadScript/fetch): $u"; fail=1; }
done
# 4. manifest icons
for u in $(grep -oE '"src": *"[^"]+"' manifest.json | sed -E 's/.*"src": *"//; s/"$//' | sort -u); do
  [ -e "$OUT/$u" ] || { echo "missing (manifest.json): $u"; fail=1; }
done
# 5. nothing from outside the allowlist
for x in supabase database docs tests tools scripts .rar-ai .github .agents .claude AGENTS.md CLAUDE.md GEMINI.md README.md CHANGELOG.md; do
  [ ! -e "$OUT/$x" ] || { echo "must not be published: $x"; fail=1; }
done
[ "$fail" = 0 ] || { echo "Pages build check FAILED"; exit 1; }
echo "Pages site OK: $(find "$OUT" -type f | wc -l) files, $(du -sh "$OUT" | cut -f1)"
