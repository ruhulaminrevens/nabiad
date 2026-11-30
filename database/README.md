# Database

The Supabase (Postgres) schema for NABIAD lives here.

| Path | What it is |
| --- | --- |
| `migrations/` | Every SQL migration, with the same file names it had at the repository root. The app's admin hints name these files, so do not rename them. |
| `migration-manifest.json` | Run order, what each file depends on, and its recorded production status. |

## Applying a migration

1. Get the owner's explicit approval. No migration is applied automatically, and none is applied by merging a PR.
2. Take a manual backup first: `select make_backup('manual');`
3. Run the file in the Supabase SQL Editor, on a staging project first when one is available.
4. Record it: set `status` to `applied` in `migration-manifest.json` and put the date and approval in `evidence`.

Each file is written to be safe to run again. Read the comment at the top of a file before running it: some have a precondition (for example `schema_mfa_required_admin.sql` locks out Admin and Boss users who have not enrolled in 2FA).

## New installation

Run the files in `migrations/` in the `order` given by the manifest. Skip `conditional` files until their precondition holds.

## Status values

- `applied`: a dated record exists; see `evidence`.
- `not-recorded`: no dated record in this repository. The live app uses most of these, but check production before relying on it.
- `conditional`: apply only when the note's precondition holds.

## Checks

`scripts/check-backup-tables.py` (run in CI) fails when a file in `migrations/` is missing from the manifest, when the manifest lists a file that does not exist, or when a `schema*.sql` file is added at the repository root.
