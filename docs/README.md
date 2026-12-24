# NABIAD documentation

Start with the [project README](../README.md) for setup, features and the release history. Database migrations and how to apply them are in [database/README.md](../database/README.md).

| Folder | What is in it |
| --- | --- |
| [guides/](guides/) | How a feature works and how to switch it on |
| [design/](design/) | UI rules every page follows |
| [rar-os/pilot-v3.1.0/](rar-os/pilot-v3.1.0/README.md) | Archived audit reports of v6.263 (December 2026): performance, security, UI and the plan for 50 to 60 users |
| [performance/](performance/) | Performance findings, measurement procedure and staging results |
| [screenshots/](screenshots/) | Images used by the README (`tally/` holds Tally Dashboard captures) |

## Guides

- [Admin module access](guides/module-access.md): Entry and Edit rights per module, and the release check.
- [Tally Dashboard](guides/tally-dashboard.md): the admin-only view of the TallyPrime mirror, and how to apply its SQL.
- [RAR-AI bot: asking RAR-AI](guides/rar-ai-ask.md): what may leave the app, and how to turn it on or off.
- [Publishing to GitHub Pages](guides/pages-deploy.md): which files app.nabiad.com serves, the one-time switch-over and how to roll back.

## Design

- [Button design rule](design/UI_BUTTONS.md): a button with the same purpose looks the same on every page.
- [UI tokens](design/UI_TOKENS.md): motion, focus, depth and dark-mode rules.

## Performance

- [Performance plan](performance/PERF_PLAN.md): dated findings, what is applied and what still needs approval. Older entries are a log; the applied status of each SQL file is kept in `database/migration-manifest.json`.
- [Real browser measurement](performance/PERF_MEASURE.md): the read-only capture procedure with `tools/perf-capture.js`.
- `performance/staging-2026-11-26.json`: staging benchmark results.

## Elsewhere

- Windows Tally Bridge: [tools/tally-bridge/README.md](../tools/tally-bridge/README.md)
- Off-site backup: [scripts/backup/README.md](../scripts/backup/README.md)
- AI project state, decisions and task records: [.rar-ai/](../.rar-ai/)
