# Task repo-structure-s2 — Publish only the app's files to GitHub Pages
- State: DONE (PR #190 merged 2026-12-01; owner switched Pages source to GitHub Actions and set PAGES_DEPLOY=actions; first workflow deploy succeeded, 8.87 MB artifact, owner confirmed the live site)
- Owner / agent / device alias: Ruhul / Claude Code (cloud)
- Repository / target branch: ruhulaminrevens/nabiad / main
- Scope: `scripts/build-pages.sh` (allowlist build into _site with five checks), `.github/workflows/pages.yml` (build + check on every PR and push; upload and deploy only when the repository variable PAGES_DEPLOY is "actions"), `docs/guides/pages-deploy.md` (switch-over and rollback), docs index, `.gitignore` `_site/`. Decision D-REPO-01 (S2).
- Exclusions: no app file, version or service worker change. Pages settings are not changed by this PR; the owner switches the source and sets the variable (guide steps 1–3).
- Evidence for the allowlist: every path named by index.html, sw.js CORE, src/*.js loadScript/fetch (vendor/*, history.enc) and manifest.json icons; `dev/*.json` demo fixtures are not in the repository and already 404 in production. Bridge updates come from raw.githubusercontent.com (D-REPO-03), not Pages.
- Tests (cloud container, 2026-12-01): build passes (39 files, 17 MB); a deliberately missing sw.js CORE file makes it fail; on a copy of the built site plus test harness: UI smoke 576 page views 0 problems, inventory rate test all passed, service worker installs, offline reload works, the only 404 is the optional dev/dist_parties.json fixture (same on main). The deploy job itself cannot run until the owner switches the setting.
- Rollback: Pages source back to "Deploy from a branch" main / root and remove PAGES_DEPLOY; or revert the merge commit (no effect while PAGES_DEPLOY is unset).
- Next safe action: none. Repository modernization plan (D-REPO-01) complete: S1, R1–R6 done, R7 cancelled (D-REPO-03), S2 done.
