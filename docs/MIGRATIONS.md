# Database migrations (baseline + Prisma Migrate)

## Current layout

```
prisma/migrations/
  00000000000000_baseline/   # full single-store schema as committed before coupons
  20261111120000_add_coupons/ # additive: coupons, coupon_redemptions, 3 enums, 5 ActivityType values
  migration_lock.toml
prisma/migrations-archive/   # the 16 original migrations (reference only, never applied)
```

`npx prisma migrate deploy` on an **empty** database now produces exactly `schema.prisma`
(verified on a disposable PostgreSQL; `prisma migrate diff` reports no difference).

## Rules from now on

- Never run `prisma db push`, `migrate reset` or `migrate dev` against production or any shared database.
- Schema changes: edit `schema.prisma` → `npx prisma migrate dev --name <change>` against a
  **local/disposable** database → review the generated SQL → commit it.
- Releases apply migrations with `npx prisma migrate deploy` only, after a backup.

## Production rollout (one-time, NOT yet done)

Production was managed with `db push`, so its real structure is **unverified**. Do not assume
it matches `schema.prisma`.

1. **Backup** the production database (full dump) and confirm it restores.
2. **Read-only drift check** (reads production, writes nothing; needs a disposable shadow DB):

   ```bash
   # Compares production with what the baseline expects
   npx prisma migrate diff \
     --from-url "$PROD_DATABASE_URL" \
     --to-migrations prisma/migrations \
     --shadow-database-url "$DISPOSABLE_SHADOW_URL" \
     --script > prod-drift.sql
   ```

   Or, without giving the tool production credentials: export `pg_dump --schema-only`
   from production, restore it into a disposable database, and run the same diff against that.

3. Interpret `prod-drift.sql`:
   - **Only the coupon objects** (`coupons`, `coupon_redemptions`, coupon enums, `COUPON_*`
     enum values) → production matches the baseline. Continue with step 4.
   - **Also drops `franchises` / `franchise_services` / `stores.franchiseId`** → production
     still has single-store-refactor leftovers. Write a separate, reviewed clean-up migration
     (data-losing; needs explicit approval and a backup) before baselining, or baseline the
     actual production shape instead.
   - **Anything else** → stop and investigate; do not baseline.
4. Mark the baseline as already applied (records history, runs no SQL):

   ```bash
   npx prisma migrate resolve --applied 00000000000000_baseline
   ```

5. Apply pending migrations (the coupon migration is additive only):

   ```bash
   npx prisma migrate deploy
   ```

6. Verify: `npx prisma migrate status` shows no pending/failed migrations, and the drift
   check from step 2 is empty.

## Risks

- Baselining a production database that differs from the baseline hides the difference
  until a later migration fails. Step 2 must be done first.
- Removing franchise leftovers deletes data; it is intentionally **not** part of the baseline.
- `migrate deploy` holds an advisory lock; run it once per release, not from multiple instances.
- The 5 `ALTER TYPE ... ADD VALUE` statements in the coupon migration cannot run inside a
  transaction block on PostgreSQL < 12; production must be PostgreSQL 12+.
