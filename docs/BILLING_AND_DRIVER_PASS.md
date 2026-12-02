# Billing, 7-Day Driver Pass & PayFast Guide

Operated for **LiftShare SA**, a subsidiary of **ClubRugbyTickets (Pty) Ltd**.

---

## 1. Pricing Model

- **Passengers:** Always **100% Free** (no platform or booking fee). Passengers pay fuel contributions directly to drivers via cash, EFT, or SnapScan.
- **Drivers (Car Owners):**
  - **7-Day Free Driver Pass (`trial`):** Granted automatically to new driver registrations (`DRIVER_TRIAL_DAYS = 7` in `src/lib/passInfo.ts`) or when an eligible passenger adds a vehicle.
  - **Monthly Unlimited Pass (`monthly_100`):** **R100** for **30 days** of unlimited ride posts.
  - **7-Day Pass (`weekly_30`):** **R30** for **7 days** of ride posts (ideal for occasional or weekend trips).

---

## 2. Automated Expiry & Reactivation Lifecycle

1. **New Driver Registration (`/profile` or `/api/users`):**
   - Selecting `R0 / 7-Day Free Pass` activates `is_driver = 1`, `driver_plan = 'trial'`, and `driver_pass_until = now + 7 days`.
   - Selecting `R100 / 30 days` or `R30 / 7 days` creates the account with saved vehicle details (`is_driver = 0`, `driver_plan = 'expired'`) and immediately launches PayFast checkout; `is_driver` switches to `1` as soon as payment completes.
2. **Automatic Downgrade to Passenger (`syncExpiredDriverPasses` in `src/lib/db.ts`):**
   - Whenever users/sessions are queried (`ensureDbInitialized`, `listUsers`, `getUserById`), any user whose `driver_plan IN ('trial', 'monthly_100', 'weekly_30')` has `driver_pass_until <= NOW()` is automatically updated to:
     - `is_driver = 0` (account status switched to **Passenger**)
     - `driver_plan = 'expired'`
   - Vehicle make, model, colour, and plate remain stored on file so the driver does not need to re-enter car details on renewal.
3. **Expired Driver Redirect & API Guard:**
   - Navigating to `/post` while `getDriverPassInfo(currentUser).status === 'expired'` executes a server redirect to `/billing?expired=1`, showing a banner explaining the Passenger switch and renewal options.
   - Direct calls to `POST /api/trips` return `HTTP 402` (`code: 'PASS_REQUIRED'`).
4. **Automatic Switch Back to Driver (`approvePaymentAndExtendPass`):**
   - Triggered by **PayFast ITN** (`POST /api/payments/payfast/itn`), **PayFast Sandbox completion** (`POST /api/payments/payfast/sandbox-complete`), or **Admin EFT Approval** (`PATCH /api/admin/payments/[id]`).
   - Atomically marks the payment `paid`, sets `is_driver = 1`, `id_verified = 1`, `license_verified = 1`, updates `driver_plan` and `driver_pass_until` (+30d or +7d), and dispatches a `Driver Pass Active!` Web Push alert.

---

## 3. PayFast Sandbox vs. Live Configuration

### Sandbox Testing (`PAYFAST_SANDBOX=true`)
- When `PAYFAST_SANDBOX=true` and `PAYFAST_MERCHANT_ID` / `PAYFAST_MERCHANT_KEY` are left blank, `src/lib/billing.ts` automatically falls back to PayFast's public sandbox merchant (`10000100` / `46f0cd694581a`) with an **empty passphrase (`''`)** so MD5 signatures validate cleanly on `https://sandbox.payfast.co.za/eng/process`.
- Because PayFast servers cannot reach `http://localhost:3000` over the public internet for ITN callbacks, `/billing` and `/api/payments/payfast/sandbox-complete` allow verified sandbox-only completion upon redirect back to `/billing?status=success&ref=...`.

### Production Switchover (`PAYFAST_SANDBOX=false`)
1. Deploy LiftShare SA behind HTTPS (`APP_URL=https://www.liftshare-sa.co.za`) so PayFast can reach `https://www.liftshare-sa.co.za/api/payments/payfast/itn`.
2. Set production environment variables on the server (not committed to git):
   - `PAYFAST_SANDBOX=false`
   - `PAYFAST_MERCHANT_ID=<live merchant id>`
   - `PAYFAST_MERCHANT_KEY=<live merchant key>`
   - `PAYFAST_PASSPHRASE=<live passphrase>`
   - Real **ClubRugbyTickets (Pty) Ltd (t/a LiftShare SA)** EFT bank details (`BANK_NAME`, `BANK_ACCOUNT_HOLDER`, `BANK_ACCOUNT_NUMBER`, `BANK_BRANCH_CODE`).
