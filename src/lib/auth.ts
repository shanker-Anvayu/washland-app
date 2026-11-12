import { NextAuthOptions } from "next-auth"
import { getServerSession } from "next-auth"
import CredentialsProvider from "next-auth/providers/credentials"
import { prisma } from "./prisma"
import bcrypt from "bcryptjs"
import { UserRole } from "@prisma/client"
import { NextResponse } from "next/server"
import { normalizeIndianMobileE164 } from "./phone"
import { consumeVerificationToken, isOtpError } from "./otp"
import { AmbiguousPhoneError, resolveCustomerForVerifiedPhone } from "./phone-accounts"

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" }
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null
        }

        const user = await prisma.user.findUnique({
          where: {
            email: credentials.email
          },
          select: {
            id: true,
            email: true,
            password: true,
            firstName: true,
            lastName: true,
            role: true,
            isActive: true,
            managedStores: {
              select: {
                id: true,
                name: true
              }
            }
          }
        })

        if (!user || !user.isActive) {
          return null
        }

        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.password
        )

        if (!isPasswordValid) {
          return null
        }

        return {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: user.role,
          storeId: user.managedStores[0]?.id ?? null,
          managedStores: user.managedStores
        }
      }
    }),
    // Mobile OTP login (customers only). `token` is the one-time LOGIN token from /api/otp/verify;
    // it is consumed here, so it can't be replayed. Never yields a role other than CUSTOMER.
    CredentialsProvider({
      id: "otp",
      name: "otp",
      credentials: {
        phone: { label: "Mobile", type: "tel" },
        token: { label: "Token", type: "text" }
      },
      async authorize(credentials) {
        const phone = normalizeIndianMobileE164(credentials?.phone)
        if (!phone || !credentials?.token) return null
        try {
          const user = await prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"phone:" + phone}))`
            await consumeVerificationToken(tx, { token: credentials.token, purpose: "LOGIN", phone })
            const customer = await resolveCustomerForVerifiedPhone(tx, phone)
            if (!customer || !customer.isActive) return null
            return tx.user.findFirst({
              where: { id: customer.id, role: "CUSTOMER", isActive: true },
              select: { id: true, email: true, firstName: true, lastName: true, role: true }
            })
          })
          if (!user) return null
          return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role, storeId: null, managedStores: [] }
        } catch (err) {
          if (err instanceof AmbiguousPhoneError) {
            console.warn("otp login: phone matches several accounts; manual review needed", err.userIds)
            return null
          }
          if (isOtpError(err)) return null
          throw err
        }
      }
    })
  ],
  session: {
    strategy: "jwt"
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role
        token.firstName = user.firstName
        token.lastName = user.lastName
        token.storeId = user.storeId
        token.managedStores = user.managedStores
      }
      return token
    },
    async session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.sub as string
        session.user.role = token.role as any
        session.user.firstName = token.firstName as string
        session.user.lastName = token.lastName as string
        session.user.storeId = (token.storeId as string | null) ?? null
        session.user.managedStores = token.managedStores as any[]
      }
      return session
    }
  },
  pages: {
    signIn: "/auth/signin",
    error: "/auth/error"
  }
}

export async function requireRole(allowedRoles: UserRole[]) {
  const session = await getServerSession(authOptions)

  if (!session?.user) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 })
  }

  const role = session.user.role as UserRole | undefined
  if (!role || !allowedRoles.includes(role)) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
  }

  return session.user
}
