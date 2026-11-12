# Archived Prisma migrations (do not apply)

These 16 migrations were the original history (2025-11-01 → 2026-02-28). They are kept
for reference only and live **outside** `prisma/migrations`, so Prisma never applies them.

Why they were archived:

- They no longer reproduce the current schema. Replaying them creates the `franchises`
  and `franchise_services` tables and a **required** `stores.franchiseId` column that the
  single-store refactor removed from `schema.prisma` (no migration was ever written for
  that refactor; the database was managed with `prisma db push`).
- A database built from them would reject store creation (missing `franchiseId`).

They were replaced by `prisma/migrations/00000000000000_baseline`, generated from the
committed single-store schema, followed by normal incremental migrations.

See `docs/MIGRATIONS.md` for the baseline procedure and production rollout steps.
