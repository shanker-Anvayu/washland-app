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
