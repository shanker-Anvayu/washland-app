/**
 * Washland rate card (service & price catalog) + an idempotent upsert into the Services tables.
 *
 * Used by:
 *   - scripts/seed-rate-card.js   (the CLI: dry-run, apply, keep-prices, retire-legacy)
 *   - prisma/seed.js              (fresh databases get the rate card; existing prices are kept)
 *
 * Every item becomes a normal Service row, so Super Admin edits name / price / unit / POS category / active in
 * Washland → Services afterwards. Matching is by service name WITHIN its rate-card category (so "Shirt" for Mens and
 * "Shirt" for Kids are two services); per-kg services also match an existing row with the same name in any category.
 * The Mens / Womens / Kids tabs of the POS come from the category names below.
 */

const PER_KG = "Laundry (Per Kg)"
const DC_MENS = "Dry Cleaning - Mens"
const DC_WOMENS = "Dry Cleaning - Womens"
const DC_KIDS = "Dry Cleaning - Kids"
const HOUSEHOLD = "Household"

/** [name, price] pairs → items of one category. */
const pieces = (rows, posCategory) => rows.map(([name, price]) => ({ name, price, uom: "NOS", posCategory }))

const RATE_CARD = [
  {
    category: PER_KG,
    description: "Laundry billed per kilogram.",
    items: [
      { name: "Wash & Iron (per kg)", price: 149, uom: "KG", posCategory: "WASH_AND_IRON", matchAnyCategory: true },
      { name: "Wash & Fold (per kg)", price: 129, uom: "KG", posCategory: "WASH_AND_FOLD", matchAnyCategory: true },
      { name: "Steam Iron (per kg)", price: 109, uom: "KG", posCategory: "IRON_ONLY", matchAnyCategory: true },
    ],
  },
  {
    category: DC_MENS,
    description: "Dry cleaning — men's garments (per piece).",
    items: pieces(
      [
        ["Shirt", 109], ["T-Shirt", 109], ["Trouser", 109], ["Pant / Track Pant", 109], ["Jeans", 109],
        ["Kurta / Jubba", 129], ["Waist Coat", 149], ["Sherwani (Normal)", 285], ["Sherwani (Design)", 485],
        ["Blazer", 299], ["Coat", 299], ["Jacket", 249], ["Leather Jacket", 449], ["Over Coat", 219],
        ["Long Coat", 349], ["Safari Suit", 199], ["Short / Boxer", 75], ["Sweater", 255], ["Sweat Shirt", 199],
        ["Hoodie", 179], ["T-Shirt Full Sleeves", 155], ["Kanduva", 69], ["Dhoti", 149], ["Silk Dhoti", 149],
        ["Socks (Pair)", 35], ["Tie", 35], ["Under Wear", 49], ["Vest / Banyan", 59], ["Pyjama", 109],
        ["Kurta Design", 189], ["Suit 2Pc", 435], ["Suit 3Pc", 499],
      ],
      "DRY_CLEANING"
    ),
  },
  {
    category: DC_WOMENS,
    description: "Dry cleaning — women's garments (per piece).",
    items: pieces(
      [
        ["Kurti", 109], ["Kurta", 119], ["Pyjama", 109], ["Salwar", 109], ["Trouser", 109], ["Track Pant", 109],
        ["Dupatta", 109], ["Jeans", 109], ["Jacket", 259], ["Dress", 119], ["Long Dress", 259], ["Petty Coat", 75],
        ["Skirt", 159], ["Skirt Short", 109], ["Skirt Long", 179], ["Lehenga", 359], ["Lehenga Design", 519],
        ["Blouse", 99], ["Blouse Design", 149], ["Saree Cotton", 199], ["Saree Normal", 289], ["Saree Silk", 299],
        ["Saree Design", 389], ["Inner Ware", 69], ["Kameez Suit", 229], ["Salwar Suit", 229], ["Top", 109],
        ["Top Simple", 109], ["Top Design", 369], ["Long Coat", 359],
      ],
      "DRY_CLEANING"
    ),
  },
  {
    category: DC_KIDS,
    description: "Dry cleaning — kids' garments (per piece).",
    items: pieces(
      [
        ["Shirt", 65], ["T-Shirt", 65], ["Pant", 65], ["Jeans", 65], ["Kurta", 80], ["Kurti", 75], ["Blazer", 125],
        ["Suit 2Pc", 199], ["Suit 3Pc", 309], ["Dress", 79], ["Blouse", 49], ["Lehenga", 149], ["Inner", 49],
        ["Skirt Short", 49], ["Skirt", 75], ["Top", 69], ["Top Simple", 69], ["Short", 49], ["Shoes", 185],
        ["Baby Blanket", 149], ["Baby Bed", 165],
      ],
      "DRY_CLEANING"
    ),
  },
  {
    category: HOUSEHOLD,
    description: "Home linen, furnishings, shoes and bags (per piece / panel / sq ft).",
    items: pieces(
      [
        ["Blanket Single", 349], ["Blanket Double", 449], ["Bed Sheet", 169], ["Quilt Single", 349],
        ["Quilt Double", 449], ["Carpet (Sft)", 49], ["Curtain (Pnl)", 159], ["Curtain Door Lining (Pnl)", 169],
        ["Curtain Window (Pnl)", 169], ["Sheer Curtain (Pnl)", 199], ["Curtain Ceiling (Pnl)", 199],
        ["Curtain Ceiling Lining (Pnl)", 229], ["Blinds (Pnl)", 259], ["Cap", 99], ["Soft Toy", 109],
        ["Soft Toy Medium", 149], ["Soft Toy Large", 219], ["Soft Toy Extra Large", 449], ["Table Cloth", 139],
        ["Door Mat", 119], ["Pillow Cover", 49], ["Pillow", 149], ["Hand Towel", 99], ["Napkin", 59], ["Shoes", 329],
        ["Sport Shoes", 349], ["Canvas Shoes", 365], ["Leather Shoes", 449], ["Bags", 265], ["Suit Case", 339],
        ["Door Mat Medium", 169], ["Sofa Covers", 119], ["Sofa Cover Seater", 159], ["Sofa Cover 4 Seater", 219],
      ],
      "HOUSEHOLD"
    ),
  },
]

const sameName = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase()
const isExpress = (s) => s.posCategory === "EXPRESS" || /express|same day/i.test(`${s.name} ${s.category ?? ""}`)

/**
 * Upsert the rate card. Idempotent: running it twice changes nothing the second time.
 *
 * options:
 *   dryRun        report only, write nothing
 *   keepPrices    never change the price of an EXISTING service (new services still get the rate-card price)
 *   retireLegacy  deactivate active services that are not on the rate card (EXPRESS services are left alone;
 *                 nothing is deleted, so old orders keep their items)
 *   log           logger (default console.log)
 */
async function applyRateCard(prisma, options = {}) {
  const { dryRun = false, keepPrices = false, retireLegacy = false, log = console.log } = options
  const report = {
    categoriesCreated: 0,
    servicesCreated: 0,
    servicesUpdated: 0,
    servicesUnchanged: 0,
    priceChanges: [],
    keptPrices: [],
    inactiveOnRateCard: [],
    duplicates: [],
    retired: [],
  }
  const touched = new Set()

  for (const group of RATE_CARD) {
    let category = await prisma.serviceCategory.findUnique({ where: { name: group.category }, select: { id: true, name: true } })
    if (!category) {
      report.categoriesCreated += 1
      if (!dryRun) {
        category = await prisma.serviceCategory.create({
          data: { name: group.category, description: group.description, isActive: true },
          select: { id: true, name: true },
        })
      } else {
        category = { id: `dry-run:${group.category}`, name: group.category }
      }
    }

    // All candidate rows for this category in one query.
    const inCategory = dryRun && category.id.startsWith("dry-run:")
      ? []
      : await prisma.service.findMany({
          where: { OR: [{ categoryId: category.id }, { category: group.category }] },
          select: { id: true, name: true, basePrice: true, uom: true, posCategory: true, isActive: true, categoryId: true, category: true },
          orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
        })

    for (const item of group.items) {
      let matches = inCategory.filter((s) => sameName(s.name, item.name))
      if (matches.length === 0 && item.matchAnyCategory) {
        matches = await prisma.service.findMany({
          where: { name: { equals: item.name, mode: "insensitive" } },
          select: { id: true, name: true, basePrice: true, uom: true, posCategory: true, isActive: true, categoryId: true, category: true },
          orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
        })
      }
      if (matches.length > 1) report.duplicates.push(`${group.category} / ${item.name} (${matches.length} rows; updating the first)`)
      const existing = matches[0]

      if (!existing) {
        report.servicesCreated += 1
        if (!dryRun) {
          const created = await prisma.service.create({
            data: {
              name: item.name,
              description: "",
              basePrice: item.price,
              category: group.category,
              categoryId: category.id,
              uom: item.uom,
              posCategory: item.posCategory,
              isActive: true,
            },
            select: { id: true },
          })
          touched.add(created.id)
        }
        continue
      }

      touched.add(existing.id)
      const data = {}
      if (existing.categoryId !== category.id) data.categoryId = category.id
      if (existing.category !== group.category) data.category = group.category
      if (existing.uom !== item.uom) data.uom = item.uom
      if (existing.posCategory !== item.posCategory) data.posCategory = item.posCategory
      const current = Number(existing.basePrice)
      if (current !== item.price) {
        if (keepPrices) report.keptPrices.push(`${group.category} / ${existing.name}: ₹${current} (rate card ₹${item.price})`)
        else {
          data.basePrice = item.price
          report.priceChanges.push(`${group.category} / ${existing.name}: ₹${current} → ₹${item.price}`)
        }
      }
      if (!existing.isActive) report.inactiveOnRateCard.push(`${group.category} / ${existing.name}`)

      if (Object.keys(data).length === 0) {
        report.servicesUnchanged += 1
        continue
      }
      report.servicesUpdated += 1
      if (!dryRun) await prisma.service.update({ where: { id: existing.id }, data, select: { id: true } })
    }
  }

  if (retireLegacy) {
    const active = await prisma.service.findMany({
      where: { isActive: true },
      select: { id: true, name: true, category: true, posCategory: true },
    })
    // In a dry run, rows that would be created are not in `touched` yet, but they don't exist either.
    const rateCardKeys = new Set(RATE_CARD.flatMap((g) => g.items.map((i) => `${g.category}::${i.name.toLowerCase()}`)))
    for (const s of active) {
      if (touched.has(s.id) || isExpress(s)) continue
      if (rateCardKeys.has(`${s.category}::${s.name.toLowerCase()}`)) continue
      report.retired.push(`${s.category} / ${s.name}`)
      if (!dryRun) await prisma.service.update({ where: { id: s.id }, data: { isActive: false }, select: { id: true } })
    }
  }

  const total = RATE_CARD.reduce((n, g) => n + g.items.length, 0)
  log(`${dryRun ? "[dry-run] " : ""}Rate card: ${total} items in ${RATE_CARD.length} categories`)
  log(
    JSON.stringify(
      {
        categoriesCreated: report.categoriesCreated,
        servicesCreated: report.servicesCreated,
        servicesUpdated: report.servicesUpdated,
        servicesUnchanged: report.servicesUnchanged,
        priceChanges: report.priceChanges.length,
        keptPrices: report.keptPrices.length,
        retired: report.retired.length,
      },
      null,
      2
    )
  )
  const section = (title, rows) => {
    if (rows.length) log(`\n${title}:\n  - ${rows.join("\n  - ")}`)
  }
  section("Price changes", report.priceChanges)
  section("Existing prices kept (--keep-prices)", report.keptPrices)
  section("On the rate card but INACTIVE (re-enable in Super Admin → Services if needed)", report.inactiveOnRateCard)
  section("Duplicate rows (review manually)", report.duplicates)
  section(retireLegacy ? "Deactivated (not on the rate card)" : "", report.retired)
  return report
}

module.exports = { RATE_CARD, applyRateCard }
