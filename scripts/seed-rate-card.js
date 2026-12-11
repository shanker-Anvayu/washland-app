#!/usr/bin/env node
/**
 * Seed / upsert the full Washland rate card into Services (idempotent).
 *
 *   node --env-file=.env.local scripts/seed-rate-card.js --dry-run     # show what would change, write nothing
 *   node --env-file=.env.local scripts/seed-rate-card.js               # apply (creates missing items, sets rate-card prices)
 *
 * Flags
 *   --dry-run        report only
 *   --keep-prices    do not change prices of services that already exist (keeps Super Admin edits)
 *   --retire-legacy  deactivate active services that are not on the rate card (EXPRESS ones are kept; nothing is deleted)
 *
 * Re-running without --keep-prices resets edited prices back to the rate card — use --keep-prices after Super Admin
 * has started editing prices in Washland → Services.
 */
const { PrismaClient } = require("@prisma/client")
const { applyRateCard } = require("../prisma/rate-card")

const args = new Set(process.argv.slice(2))
const known = new Set(["--dry-run", "--keep-prices", "--retire-legacy", "--help", "-h"])
for (const a of args) {
  if (!known.has(a)) {
    console.error(`Unknown option: ${a}`)
    process.exit(2)
  }
}
if (args.has("--help") || args.has("-h")) {
  console.log("Usage: node --env-file=<env file> scripts/seed-rate-card.js [--dry-run] [--keep-prices] [--retire-legacy]")
  process.exit(0)
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Run with: node --env-file=<your env file> scripts/seed-rate-card.js --dry-run")
  process.exit(2)
}

const prisma = new PrismaClient()

applyRateCard(prisma, {
  dryRun: args.has("--dry-run"),
  keepPrices: args.has("--keep-prices"),
  retireLegacy: args.has("--retire-legacy"),
})
  .then(() => {
    if (args.has("--dry-run")) console.log("\nDry run only — nothing was written. Re-run without --dry-run to apply.")
  })
  .catch((error) => {
    console.error("Rate card seed failed:", error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
