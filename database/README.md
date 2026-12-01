# Database

The Supabase (Postgres) schema for NABIAD lives here.

| Path | What it is |
| --- | --- |
| `migrations/` | Every SQL migration, with the same file names it had at the repository root. The app's admin hints name these files, so do not rename them. |
| `migration-manifest.json` | Run order, dependencies, recorded status, SHA-256 checksum and latest production evidence for every file. |
| `evidence/` | Read-only production checks: the catalog query and dated results. |

## Applying a migration

1. Get the owner's explicit approval. No migration is applied automatically, and none is applied by merging a PR.
2. Take a manual backup first: `select make_backup('manual');`
3. Run the file in the Supabase SQL Editor, on a staging project first when one is available.
4. Record it: set `status` to `applied` in `migration-manifest.json` and put the date and approval in `evidence`.

A listed file must not change afterwards, because production ran that exact content. To change behaviour, add a new file and list it with its `sha256` (`python3 scripts/check-migrations.py --print`).

Each file is written to be safe to run again. Read the comment at the top of a file before running it: some have a precondition (for example `schema_mfa_required_admin.sql` locks out Admin and Boss users who have not enrolled in 2FA).

## New installation

Run the files in `migrations/` in the `order` given by the manifest. Skip `conditional` files until their precondition holds.

## Status values

- `applied`: a dated record exists; see `evidence`.
- `not-recorded`: no dated record in this repository. The live app uses most of these, but check production before relying on it.
- `conditional`: apply only when the note's precondition holds.

`production` holds the latest read-only check against the production catalog. It shows that the objects a file creates exist, and whether the functions it defines last run the same code. It does not show when the file was applied, so it does not change `status`.

## Checks

`scripts/check-backup-tables.py` (run in CI) fails when a file in `migrations/` is missing from the manifest, when the manifest lists a file that does not exist, or when a `schema*.sql` file is added at the repository root.

`scripts/check-migrations.py` (run in CI) fails when a listed file's SHA-256 differs from the manifest.

## Production evidence

1. Run `evidence/catalog.sql` in the Supabase SQL Editor. It reads system catalogs only.
2. Save the JSON value to a file outside the repository and run `python3 scripts/migration-evidence.py <file>`.
3. Save the output as `evidence/production-<date>.md` and update `production` in the manifest.

Never run a migration to "check" it.
