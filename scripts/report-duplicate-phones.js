#!/usr/bin/env node
/**
 * READ-ONLY report of phone numbers shared by more than one account, after normalising to E.164 (+91).
 * Run this BEFORE relying on phone uniqueness (OTP login / walk-in claiming) on an existing database.
 *
 *   node scripts/report-duplicate-phones.js            # human-readable
 *   node scripts/report-duplicate-phones.js --json     # machine-readable
 *
 * It never writes, merges, deletes or overwrites anything. Resolve each group manually.
 * Masked phone numbers and account ids only (no emails/passwords are printed).
 */
const { PrismaClient } = require("@prisma/client")

function normalize(input) {
  if (typeof input !== "string") return null
  let d = input.replace(/\D/g, "")
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2)
  else if (d.length === 11 && d.startsWith("0")) d = d.slice(1)
  return /^[6-9]\d{9}$/.test(d) ? `+91${d}` : null
}
const mask = (e164) => `${e164.slice(0, 3)}******${e164.slice(-4)}`

async function main() {
  const prisma = new PrismaClient()
  try {
    // Runs inside a READ ONLY transaction: PostgreSQL itself rejects any write.
    const users = await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY')
      return tx.user.findMany({
        where: { OR: [{ phone: { not: null } }, { verifiedPhone: { not: null } }] },
        select: { id: true, role: true, phone: true, verifiedPhone: true, email: true, createdAt: true, _count: { select: { orders: true } } },
      })
    }, { timeout: 120000 })
    const groups = new Map()
    const invalid = []
    for (const u of users) {
      const key = u.verifiedPhone || normalize(u.phone)
      if (!key) { invalid.push({ id: u.id, role: u.role }); continue }
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(u)
    }
    const duplicates = [...groups.entries()]
      .filter(([, list]) => list.length > 1)
      .map(([phone, list]) => ({
        phone: mask(phone),
        accounts: list.map((u) => ({
          id: u.id,
          role: u.role,
          verified: Boolean(u.verifiedPhone),
          walkInPlaceholder: u.email.endsWith("@walkin.washland.invalid"),
          orders: u._count.orders,
          createdAt: u.createdAt.toISOString(),
        })),
      }))

    if (process.argv.includes("--json")) {
      console.log(JSON.stringify({ scanned: users.length, duplicateGroups: duplicates, unparseablePhones: invalid }, null, 2))
      return
    }
    console.log(`Accounts with a phone: ${users.length}`)
    console.log(`Numbers shared by more than one account: ${duplicates.length}`)
    for (const g of duplicates) {
      console.log(`\n${g.phone}`)
      for (const a of g.accounts) {
        console.log(`  - ${a.id}  ${a.role}${a.verified ? "  VERIFIED" : ""}${a.walkInPlaceholder ? "  walk-in placeholder" : ""}  orders=${a.orders}  created=${a.createdAt}`)
      }
    }
    console.log(`\nStored phones that are not valid Indian mobiles: ${invalid.length}`)
    if (duplicates.length) {
      console.log("\nReview each group manually. The app never merges accounts: several unverified walk-in placeholders")
      console.log("return a 'manual review' error, and a self-registered account with an unverified number is never")
      console.log("signed into by OTP (its owner signs in with the password and verifies the number in their profile).")
      console.log("Nothing has been changed.")
    }
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
