# Walk-in POS, garment tags, WhatsApp bills, date ranges, customer history

## Database change (apply BEFORE deploying this code)
`prisma/migrations/20261209100000_pos_walkin_fields/migration.sql` — additive only, idempotent (`IF NOT EXISTS`):

| table | new columns |
|---|---|
| `services` | `uom` (`NOS`/`KG`, default `NOS`), `posCategory` (nullable) |
| `orders` | `pickupTime`, `deliveryTime`, `paymentMethod` |
| `order_items` | `uom`, `measure` (exact No/Kg), `noOfClothes`, `remark` |

It also sets `uom='KG'` for services whose name contains "per kg".
Prisma selects every column, so **if the code is deployed without the migration every order query fails** (P2022).
Production was created with `db push` (see `docs/MIGRATIONS.md`), so run the SQL file directly
(Supabase SQL editor, or `prisma db execute --file ...`) rather than `migrate deploy`.

## Walk-in POS (`/admin/orders/walk-in`)
Customer picker (+ quick create with OTP) → six category buttons + item search → item grid → order table
(`Service Name | Name | UOM | No / Kg | No Of Clothes | Price | Total Price | Remark | Action`).
`Total = price × No/Kg` (Kg lines accept 2 decimals; Nos lines whole numbers). Prices always come from the server.
A service is Kg or Nos via **Super Admin → Services → Billing unit**; its POS button via **Walk-in POS category**
(`Auto` derives it from the name/catalog category). Walk-in order numbers are sequential (100001, 100002 …).
Walk-in failures now return a `code` (shown as "ref …"): `P2028` = DB transaction timeout, `P2021/P2022` = migration not applied.

## Garment tags
One tag per garment: Kg lines → `No Of Clothes` tags (`1/25`…`25/25`); Nos lines → quantity tags. Printed through an
isolated iframe (`@media print`, 58 mm roll, page break + `------------` after each tag) automatically after confirming
(toggle on the confirmation screen) and from **Order Details → Print Garment Tags**. Code: `src/lib/garment-tags.ts`.

## WhatsApp
* Automatic: `src/lib/whatsapp.ts`, controlled by `WHATSAPP_MODE` = `dry-run` (default, logs only) | `cloud` (Meta WhatsApp Cloud API)
  | `webhook` (bridge to MSG91/Twilio/etc.) | `off`. See `.env.example`. Sending never blocks or fails an order.
* Manual: **Share Bill on WhatsApp** (`https://wa.me/<phone>?text=…`) + **Copy Bill** on the confirmation screen and on both order-detail pages.
* Business-initiated Cloud API messages outside the 24h window need an approved template (`WHATSAPP_TEMPLATE_NAME`, 4 variables).

## Super Admin
* Dashboard → Sales & Payment Report: `Daily / Monthly / Quarterly / Custom Range` (`period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD`, inclusive IST days, max 366).
* Order Management: From/To date filter (`GET /api/admin/orders?from=&to=`), combinable with status.
* Customer History (`/washland/customers`): search by mobile → profile, spend, advance (wallet) / outstanding (unpaid orders), all-store order history.

## Permissions
Store admins can only enable/disable services. `PATCH /api/admin/store-services/:id` returns 403 when a store admin sends `price` or
`clearOverride`; `POST /api/admin/services` is Super Admin only.

---

## Create New Order (Store Admin) — Dec 2026 update
`/admin/orders/new` ("Create New Order" in the sidebar) is now the POS screen above; `/admin/orders/walk-in` renders the
same component (`src/components/orders/CreateOrderPos.tsx`). The old dropdown-based form (client-side prices) is gone;
`POST /api/admin/orders` is unchanged for other callers.

* **`+` beside Customer** opens a dialog (Name, Mobile, Address, optional Email). The mobile is verified with the
  existing WALK_IN OTP, then `POST /api/admin/customers` creates the customer + address (or, for an already-verified
  number, returns that customer and adds the address). The customer and that address are selected automatically.
* **Address**: "Store counter (walk-in)" (default) or one of the customer's saved addresses. The walk-in API accepts
  an optional `addressId` that must belong to the customer.
* **Schedule**: Order Date, Pickup / Delivery Date, Pickup / Delivery **Time Slot** (2-hour windows, `POS_TIME_SLOTS`).
* **DRY CLEANING sub-tabs** `All · Mens · Womens · Kids` come from the service's catalog category name
  (`Dry Cleaning - Mens` / `- Womens` / `- Kids`). Super Admin moves an item between tabs by changing its category.

## Rate card (full service & price catalog)
Data + idempotent upsert: `prisma/rate-card.js` (120 items, 5 categories). CLI:

```
node --env-file=.env.local scripts/seed-rate-card.js --dry-run       # report only
node --env-file=.env.local scripts/seed-rate-card.js                 # apply rate-card prices
node --env-file=.env.local scripts/seed-rate-card.js --keep-prices   # add missing items, keep edited prices
node --env-file=.env.local scripts/seed-rate-card.js --retire-legacy # also deactivate services not on the card (not EXPRESS)
```
Matching is by name within the rate-card category; per-kg items also adopt an existing same-named row from any category
(e.g. the old "Wash & Fold (per kg)"). Nothing is ever deleted. `prisma db seed` applies the rate card with `--keep-prices`
semantics. Requires the `uom` / `posCategory` columns (migration `20261209100000_pos_walkin_fields`).

## Garment tags (new format)
Numbered across the whole order (`1/N … N/N`, N = total pieces):
```
Adult (Wash&Fold)      <Segment> (<Category>)     Segment = Mens / Womens / Kids, else Adult
Wash and Fold 1/25     Kg lines: service name · piece lines: item name, e.g. "Shirt 3/12"
103840
WASHLAND
NAVEEN GOUD            customer name (a customer code is prefixed when one is passed)
Wed 09 Dec 2026
----------------
```
58 mm / 80 mm roll is chosen next to **Print Garment Tags** and remembered per device (also used for auto-print).

## Invoice link, PDF and WhatsApp
* `/invoice/<orderId>?t=<token>`: public, read-only, `noindex` invoice. The token is an HMAC of the order id with
  `INVOICE_LINK_SECRET` (falls back to `NEXTAUTH_SECRET`); no DB column. Rotating the secret invalidates shared links.
  The page masks the mobile number.
* WhatsApp text now includes **Paid** / **Balance due** and **View invoice: <link>**.
* **Share on WhatsApp**, **Share PDF** (Web Share API with a generated PDF, shown only where the device supports file
  sharing), **Download PDF**, **Copy Bill**, **Open Invoice** on the confirmation screen and both order-detail pages.
