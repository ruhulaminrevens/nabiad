# Changelog

Each app version bumps `sw.js` and every `?v=` in `index.html`. When a new version reaches `main`,
`.github/workflows/release.yml` publishes a GitHub Release using the matching section below.

## v6.193

**Release: What's new, system status and automated UI testing** (frontend only)

- **What's new panel.** Shown once after each release on the dashboard (never over a half-filled form). Reopen it any time from **Settings → App & data**, the Ctrl K search ("what's new") or **Shift N**.
- **Settings → App & data** shows the exact version and release date, and whether offline mode is ready on this device.
- **Ctrl K search** also finds *What's new* and *Keyboard shortcuts*.
- Includes v6.192: skip-to-content button, screen-reader announcements for page changes and messages, `?` keyboard shortcut help.
- **Automated UI smoke test** (`tools/ui-smoke-test.js`, runs in CI): demo mode with made-up sample data, every page for Admin, Staff and Boss, at phone (390 px) and desktop (1366 px) width, light and dark, বাংলা and English. It fails on any script error, failed request or sideways page scroll. 576 page views, 0 problems.
- **Release workflow**: a GitHub Release is created automatically for each new version on `main`; existing tags are never overwritten.
- README brought up to date (version, checks, releases).

Not changed: database schema, Supabase settings, Tally posting, the Windows Bridge, backups, and stored data. No migration is needed.

## v6.192

- Skip-to-content button and `main` landmark; route changes announced to screen readers.
- Toasts announce themselves (`role=alert` for errors, `status` otherwise).
- `?` opens a keyboard shortcut help dialog.

## v6.104 – v6.191

See the release notes table in the README and the merged pull requests (#94 – #174).
