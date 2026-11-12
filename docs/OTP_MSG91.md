# SMS OTP (MSG91)

Washland verifies mobile numbers with a one-time SMS code for:

| Purpose | Who | Where |
|---|---|---|
| `SIGNUP` | public | `/auth/signup`: the number must be verified before the account is created |
| `LOGIN` | public (customers only) | `/auth/signin` → "Mobile OTP" tab (NextAuth provider `otp`) |
| `PHONE_CHANGE` | signed-in customer | `/customer/profile`: the new number must be verified |
| `WALK_IN` | store admin / super admin | `/admin/orders/walk-in`: services and billing unlock only after verification |

## How it works

1. `POST /api/otp/send { phone, purpose, storeId? }` creates an `otp_challenges` row and sends the SMS.
2. `POST /api/otp/verify { challengeId, code, storeId? }` checks the code **on the server** (MSG91 verifies it in real mode). On success it returns a one-time **verification token**.
3. The form submits the token. The backend consumes it once, inside the same database transaction that creates the account, signs in, changes the phone or creates the walk-in order. Tokens are bound to:
   - the purpose and the phone number
   - for `PHONE_CHANGE`, the signed-in user
   - for `WALK_IN`, the employee **and** the store

   Another employee or store can't reuse a token.
4. `POST /api/otp/resend { challengeId }` is subject to a cooldown, a resend cap and the rate limits.

### Safety rules

- **Expiry and attempts:** codes expire after `OTP_EXPIRY_MINUTES` (default 5). After `OTP_MAX_ATTEMPTS` (default 5) wrong codes the challenge is locked.
- **Rate limits:** per phone and per IP per hour, persisted in `otp_send_logs`, so they hold across instances and restarts.
- **No plaintext codes:** in MSG91 mode the code is never stored (MSG91 holds it). In mock mode only an HMAC hash is stored. Codes, tokens and the authkey are never logged.
- **No account enumeration:**
  - LOGIN always answers "sent". For numbers without a loginable customer account no SMS is sent, and that challenge can never verify.
  - Signup reports "already registered" only after the caller has proven they own the number.
- **Login role:** OTP login only ever signs into `CUSTOMER` accounts. Staff keep email and password.
- **Walk-ins:** a customer whose number is already verified (`users.verifiedPhone`) is reused without a new OTP. Otherwise the order API rejects the request (`400 VERIFICATION_REQUIRED`) unless a valid `WALK_IN` token is consumed.

### Existing data and walk-in placeholders

- `users.verifiedPhone` (E.164, `UNIQUE`) is set **only** after server-side verification. The old `users.phone` column is unchanged.
- OTP login, and walk-in reuse without a new OTP, only ever use an account whose number is **already verified**.
- A verified number is linked automatically only to exactly **one** older, unverified **walk-in placeholder** (`…@walkin.washland.invalid`: staff-created, no self-chosen credentials). Its id, orders, coupon redemptions and limits are unchanged.
- A **self-registered** account whose number was never verified is **never** linked or signed into by OTP, because anyone could have typed that number. Its owner signs in with email and password and verifies the number under **Profile** (`PHONE_CHANGE`). A walk-in on that number creates a separate verified placeholder, which the duplicate report then lists for review.
- When a number matches **several** unverified accounts, nothing is merged. The request fails with `409 AMBIGUOUS_PHONE` and the number needs manual review.
- **Admin edits:** `/api/admin/users`, `/api/admin/users/[id]` and the store-manager fields in `/api/admin/stores` cannot change or clear an OTP-verified number (`409 PHONE_CONFLICT`; only the customer can change it, with a new OTP). They also cannot give any account a number another account already uses. Numbers they save are stored in E.164.
- **Claiming:** if a walk-in placeholder (`…@walkin.washland.invalid`) signs up online with the same verified number, the placeholder account is claimed (same user id). Its email, password and name are set from the signup form, so earlier walk-in orders and coupon usage stay with the customer.
- Before going live on an existing database, run the report. It runs in a PostgreSQL `READ ONLY` transaction, so the database itself rejects any write:

  ```
  DATABASE_URL="<connection string>" node scripts/report-duplicate-phones.js
  ```

## Modes

| Condition | Mode |
|---|---|
| `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` set | **msg91**: real SMS |
| keys missing, `NODE_ENV` ≠ production | **mock**: no SMS. A random code is shown in a yellow "DEVELOPMENT MOCK SMS" banner. |
| keys missing, `NODE_ENV` = production | **disabled**: 503 |

Mock mode can never be used in production:
- `OTP_PROVIDER=mock` is ignored there.
- Mock challenges and tokens are rejected even if they already exist in the database.

Switching to MSG91 only needs environment variables. There are no hard-coded test codes.

## MSG91 account setup (to do when credentials are available)

1. **DLT registration (TRAI, mandatory for SMS in India)** on a DLT portal (Jio, Vodafone-Idea, Airtel, BSNL, …):
   - register the business as the **Principal Entity**, and note the **PE ID**
   - register a 6-character **Sender ID / header** (e.g. `WSHLND`)
   - register a **Service-Implicit / OTP content template**, e.g.:
     `{#var#} is your Washland verification code. It is valid for 5 minutes. Do not share it with anyone.`
     Note the **DLT Template ID**.
2. **MSG91 dashboard:**
   - add the PE ID and the Sender ID (it must match DLT)
   - go to **OTP → Create template**: paste the exact DLT-approved text with MSG91's OTP variable, enter the DLT Template ID, choose the sender, and set the OTP length to 6 and the expiry to 5 minutes
   - note the **MSG91 template id** → `MSG91_OTP_TEMPLATE_ID`
   - go to **Authkey → create a key** → `MSG91_AUTH_KEY`. New keys have **IP whitelisting** enabled; add the server's outbound IPs, or disable whitelisting if the host has no static IPs (e.g. Vercel). Weigh that against the risk.
   - add SMS credits and set low-balance alerts
3. Set `MSG91_AUTH_KEY` and `MSG91_OTP_TEMPLATE_ID` in the hosting environment. Never set them as `NEXT_PUBLIC_*`.
4. **Verify the API contract with one approved test number** (see below) before opening to customers.

### API calls used (`src/lib/msg91.ts`)

| | Request (header `authkey`) | Success |
|---|---|---|
| send | `POST https://control.msg91.com/api/v5/otp?template_id=…&mobile=91XXXXXXXXXX&otp_expiry=5` | `{"type":"success","request_id":…}` |
| verify | `GET …/otp/verify?otp=…&mobile=91XXXXXXXXXX` | `{"type":"success"}` |
| resend | `GET …/otp/retry?retrytype=text&mobile=91XXXXXXXXXX` | `{"type":"success"}` |

Only an explicit `"type":"success"` is accepted. The client also handles:
- HTTP errors, non-JSON bodies and unknown shapes → "unavailable / invalid response"
- timeouts (`MSG91_TIMEOUT_MS`, default 10 s)

**To confirm with real credentials:** these parameters come from MSG91's published v5 OTP API as described by SDKs and API catalogues. Check them against the API reference in your MSG91 dashboard, specifically:
- whether `authkey` is accepted as a header (it is used as a header here)
- the `otp_expiry` unit (minutes)
- the exact error `message` strings

The official docs site could not be fetched during development.
