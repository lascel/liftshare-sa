# API Reference

All API routes run on Next.js Route Handlers (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`).
User sessions use the `liftshare_user_id` cookie (`src/lib/session.ts`); Admin endpoints verify the signed `liftshare_admin` HMAC cookie (`src/lib/adminAuth.ts`).

---

## Health & Users

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness & PostgreSQL connectivity check (`{ ok, db: 'postgres' }`). |
| `GET` | `/api/users` | Session | Returns `{ currentUser, users }` after syncing any expired driver passes. |
| `POST` | `/api/users` | Public | Either switches active demo account (`{ switchUserId }`) or registers a new user (`name`, `phone`, `bio`, `isDriver`, `registrationPlan`, vehicle fields, `popiaConsent: true`). |
| `PATCH` | `/api/users` | Session | Updates current user's bio and vehicle details (auto-grants 7-day free pass if eligible first-time driver). |

---

## Trips, Seat Requests & Chat

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/trips` | Public | Filters upcoming trips (`origin`, `destination`, `date`, `tripType`, `onlyAvailable`, `sort=soonest\|nearest\|price_asc\|seats_desc`, `q`, `lat`, `lng`). |
| `POST` | `/api/trips` | Active Driver | Publishes a lift (including `shareToFacebook` opt-in flag). Returns `402 PASS_REQUIRED` if driver pass is expired or missing; asynchronously publishes POPIA-safe post to Facebook Page when configured. |
| `GET` | `/api/trips/[id]` | Public | Loads single trip details and driver profile. |
| `DELETE` | `/api/trips/[id]` | Trip Owner | Cancels a trip (`status = 'cancelled'`). |
| `POST` | `/api/trips/[id]/requests` | Passenger Session | Creates a seat request + opening message, then fires a Web Push alert to `trip.driverId`. |
| `GET` | `/api/requests` | Session | Lists all ride requests where current user is driver or passenger. |
| `GET` | `/api/requests/[id]` | Participant | Returns `{ currentUser, request, messages }`. |
| `PATCH` | `/api/requests/[id]` | Driver / Passenger | Actions: `confirm`, `decline`, `set_fee` (driver only), `cancel` (either party). Sends Web Push alert to the other participant. |
| `POST` | `/api/requests/[id]/messages` | Participant | Appends text message and/or live GPS coordinates (`locationLat`, `locationLng`, `locationLabel`) and notifies recipient via Web Push. |

---

## Billing & PayFast

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/billing` | Session | Returns `{ currentUser, passInfo, plans, payments, payfast, eftDetails }`. |
| `POST` | `/api/payments/checkout` | Session | Initiates `monthly_100` (R100/30d) or `weekly_30` (R30/7d) checkout via `eft` (returns bank details + reference) or `payfast` (returns signed `payfastUrl` + form `fields`). |
| `POST` | `/api/payments/payfast/itn` | PayFast Signature | Receives PayFast Instant Transaction Notification (`application/x-www-form-urlencoded`), verifies MD5 signature + gross amount, extends driver pass, sets `is_driver = 1`, and sends Web Push alert. |
| `POST` | `/api/payments/payfast/sandbox-complete` | Session (Sandbox only) | Confirms pending PayFast payment locally when `PAYFAST_SANDBOX=true` (returns `403` in live mode). |

---

## Web Push Notifications

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/push/subscribe` | Session | Returns `{ publicKey, subscribed, subscriptionCount, currentUserId }`. |
| `POST` | `/api/push/subscribe` | Session | Validates HTTPS `endpoint` + `keys.p256dh` + `keys.auth` and upserts subscription for current user (`201`). |
| `DELETE` | `/api/push/subscribe` | Session | Removes `{ endpoint }` (or all subscriptions for current user) and returns updated counts. |
| `POST` | `/api/push/test` | Session | Sends an immediate test Web Push alert (`LiftShare SA Alerts Active`) to current user's subscriptions. |

---

## POPIA Data Rights (Act 4 of 2013)

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/popia/export` | Session | Downloads complete personal data JSON export (profile, vehicle, trips, requests, messages, payments, push summary). |
| `POST` | `/api/popia/erasure-request` | Session | Submits a Section 24 data removal request queued in Admin Console. |

---

## Admin Console Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/admin/login` | Public | Verifies `ADMIN_USERNAME` / `ADMIN_PASSWORD` (`timingSafeEqual`) and sets `liftshare_admin` HttpOnly cookie. |
| `DELETE` | `/api/admin/login` | Public | Clears `liftshare_admin` cookie. |
| `GET` | `/api/admin/overview` | Admin Cookie | Returns revenue/KPI stats, pending/all payments, users with `passInfo`, and POPIA erasure queue. |
| `PATCH` | `/api/admin/users/[id]` | Admin Cookie | Actions: `grant_monthly`, `grant_weekly`, `grant_trial` (7d), `expire` (downgrades to Passenger), `toggle_verified`. |
| `DELETE` | `/api/admin/users/[id]` | Admin Cookie | Immediately executes safe POPIA erasure for a user. |
| `PATCH` | `/api/admin/payments/[id]` | Admin Cookie | Approves (`approve` -> restores Driver status + sends Web Push) or rejects (`reject`) a pending EFT payment. |
| `PATCH` | `/api/admin/popia/[id]` | Admin Cookie | Executes (`execute`) or dismisses (`reject`) a queued POPIA erasure request (also removes linked Facebook posts). |
| `GET` | `/api/admin/facebook` | Admin Cookie | Returns Facebook Page connection status, sync counts, and latest trips with POPIA-safe formatted post previews. |
| `POST` | `/api/admin/facebook` | Admin Cookie | Publishes `{ tripId }` to the Facebook Page (or returns a `dryRun` preview if Page credentials are not yet configured). |
