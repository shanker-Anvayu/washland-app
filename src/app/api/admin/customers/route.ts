import { NextRequest, NextResponse } from "next/server"
import { randomBytes } from "crypto"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { requireAdminHybrid } from "@/lib/hybrid-auth"
import { assertStoreInScope, getScope, isStoreScopeError } from "@/lib/scope"
import { hashPassword } from "@/lib/password"
import { consumeVerificationToken, isOtpError, otpErrorBody } from "@/lib/otp"
import { AmbiguousPhoneError, WALKIN_PLACEHOLDER_EMAIL_DOMAIN, findVerifiedCustomer, resolveCustomerForVerifiedPhone } from "@/lib/phone-accounts"
import { normalizeIndianMobile, WALK_IN_ADDRESS_TITLE } from "@/lib/walk-in"
import { balancesFor, displayName } from "@/lib/customer-lookup"
import { logActivity } from "@/lib/activity-logger"

export const dynamic = "force-dynamic"

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "")

class InputError extends Error {
  constructor(message: string, readonly status = 400, readonly code?: string) {
    super(message)
  }
}

const addressSelect = { id: true, title: true, street: true, city: true, state: true, zipCode: true, isDefault: true } satisfies Prisma.AddressSelect

/**
 * POST /api/admin/customers — create a customer from the store counter ("+" next to the customer picker).
 * Body: { storeId, name, phone, email?, address: { street, city, state, zipCode, title? }, otpToken? }
 *
 * Same rules as the walk-in POS: the mobile number is proven with a WALK_IN OTP (bound to this employee + store)
 * unless it already belongs to a verified customer — in that case the existing customer is returned (name and email
 * are never overwritten) and the address is added to their account. The response is ready for the order form:
 * the customer (with balances and addresses) plus the id of the address to select.
 */
export async function POST(request: NextRequest) {
  const auth = await requireAdminHybrid(request, ["SUPER_ADMIN", "STORE_ADMIN"])
  if (auth instanceof NextResponse) return auth
  const scope = getScope(auth)

  let body: any
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const storeId = typeof body?.storeId === "string" ? body.storeId : ""
  const name = clean(body?.name, 100)
  const phone = normalizeIndianMobile(typeof body?.phone === "string" ? body.phone : "")
  const emailRaw = clean(body?.email, 254).toLowerCase()
  const street = clean(body?.address?.street, 200)
  const city = clean(body?.address?.city, 80)
  const state = clean(body?.address?.state, 80)
  const zipCode = clean(body?.address?.zipCode, 10).replace(/\s/g, "")
  const title = clean(body?.address?.title, 40) || "Home"

  if (!storeId) return NextResponse.json({ error: "storeId is required" }, { status: 400 })
  if (name.length < 2) return NextResponse.json({ error: "Enter the customer name (at least 2 characters)" }, { status: 400 })
  if (!phone) return NextResponse.json({ error: "Enter a valid 10-digit Indian mobile number" }, { status: 400 })
  if (emailRaw && (!EMAIL_RE.test(emailRaw) || emailRaw.endsWith(WALKIN_PLACEHOLDER_EMAIL_DOMAIN))) {
    return NextResponse.json({ error: "Enter a valid email address, or leave it empty" }, { status: 400 })
  }
  if (street.length < 3) return NextResponse.json({ error: "Enter the address (house / street)" }, { status: 400 })
  if (!city) return NextResponse.json({ error: "Enter the city" }, { status: 400 })
  if (!state) return NextResponse.json({ error: "Enter the state" }, { status: 400 })
  if (!/^\d{6}$/.test(zipCode)) return NextResponse.json({ error: "Enter a valid 6-digit PIN code" }, { status: 400 })
  if (title === WALK_IN_ADDRESS_TITLE) return NextResponse.json({ error: `"${WALK_IN_ADDRESS_TITLE}" is reserved; use another address label` }, { status: 400 })

  try {
    await assertStoreInScope(storeId, scope)
  } catch (scopeError) {
    if (isStoreScopeError(scopeError)) return NextResponse.json({ error: scopeError.message }, { status: 403 })
    throw scopeError
  }

  const [firstName, ...rest] = name.split(" ")
  const lastName = rest.join(" ") || "-"
  const placeholderPasswordHash = await hashPassword(randomBytes(24).toString("hex"))
  const e164 = `+91${phone}`

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext(${"phone:" + e164}))`

      let created = false
      let customer: { id: string } | null = await findVerifiedCustomer(tx, e164)
      if (!customer) {
        await consumeVerificationToken(tx, {
          token: body?.otpToken,
          purpose: "WALK_IN",
          phone: e164,
          binding: { employeeId: scope.userId, storeId },
        })
        customer = await resolveCustomerForVerifiedPhone(tx, e164)
      }
      if (!customer) {
        if (emailRaw) {
          const taken = await tx.user.findUnique({ where: { email: emailRaw }, select: { id: true } })
          if (taken) throw new InputError("This email is already used by another account. Search for that customer, or leave email empty.", 409, "EMAIL_TAKEN")
        }
        customer = await tx.user.create({
          data: {
            // Without an email the account gets a non-routable placeholder login (claimable later by OTP sign-up).
            email: emailRaw || `walkin-${phone}-${randomBytes(3).toString("hex")}${WALKIN_PLACEHOLDER_EMAIL_DOMAIN}`,
            password: placeholderPasswordHash,
            firstName,
            lastName,
            phone: e164,
            verifiedPhone: e164,
            phoneVerifiedAt: new Date(),
            role: "CUSTOMER",
          },
          select: { id: true },
        })
        created = true
      }

      // Reuse an identical address instead of duplicating it.
      let address = await tx.address.findFirst({
        where: { userId: customer.id, street: { equals: street, mode: "insensitive" }, zipCode },
        select: { id: true },
      })
      if (!address) {
        const hasDefault = await tx.address.count({ where: { userId: customer.id, isDefault: true } })
        address = await tx.address.create({
          data: { userId: customer.id, title, street, city, state, zipCode, isDefault: hasDefault === 0 },
          select: { id: true },
        })
      }
      return { customerId: customer.id, addressId: address.id, created }
    }, TX_OPTIONS)

    const user = await prisma.user.findUniqueOrThrow({
      where: { id: result.customerId },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        verifiedPhone: true,
        addresses: { where: { title: { not: WALK_IN_ADDRESS_TITLE } }, select: addressSelect, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      },
    })
    const balances = (await balancesFor([user.id])).get(user.id) ?? { advance: 0, outstanding: 0 }

    if (result.created) {
      await logActivity({
        type: "USER_REGISTERED",
        description: `Customer ${displayName(user)} created at the store counter`,
        userId: user.id,
        metadata: { storeId, createdBy: scope.userId, source: "store-admin-create-order" },
      }).catch(() => {})
    }

    return NextResponse.json({
      success: true,
      created: result.created,
      addressId: result.addressId,
      customer: {
        id: user.id,
        name: displayName(user),
        phone,
        email: user.email.endsWith(WALKIN_PLACEHOLDER_EMAIL_DOMAIN) ? null : user.email,
        verified: Boolean(user.verifiedPhone),
        advance: balances.advance,
        outstanding: balances.outstanding,
        addresses: user.addresses,
      },
    }, { status: result.created ? 201 : 200 })
  } catch (err) {
    if (err instanceof InputError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
    if (isOtpError(err)) return NextResponse.json(otpErrorBody(err), { status: err.status })
    if (err instanceof AmbiguousPhoneError) return NextResponse.json({ error: err.message, code: err.code }, { status: 409 })
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json({ error: "This mobile number or email is already used by another account." }, { status: 409 })
    }
    console.error("Create customer failed:", err)
    const code = err instanceof Prisma.PrismaClientKnownRequestError ? err.code : err instanceof Error ? err.name : "UNKNOWN"
    return NextResponse.json({ error: "Failed to create customer", code }, { status: 500 })
  }
}
