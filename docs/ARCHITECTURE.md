# Architecture & Technical Overview

LiftShare SA is built as a full-stack Next.js 15 App Router Progressive Web App backed by PostgreSQL 16 (`pg`), Leaflet/OpenStreetMap maps, and VAPID Web Push notifications.

---

## 1. Technology Stack

- **Framework:** Next.js 15 (App Router, `output: 'standalone'`), React 19, TypeScript
- **Styling:** Tailwind CSS 3 + custom responsive scroll utilities in `src/app/globals.css`
- **Database:** PostgreSQL 16 (`pg` connection pool, auto-initialized schema & idempotent migrations in `src/lib/db.ts`)
- **Maps & Geolocation:** `leaflet` + OpenStreetMap tiles + browser Geolocation API
- **Push Notifications:** `web-push` (VAPID) + Service Worker (`public/sw.js`)
- **Payments:** PayFast ITN + Sandbox Checkout + Manual EFT workflow (`src/lib/billing.ts`)
- **Runtime:** Docker Compose (`liftshare-postgres` + `liftshare-sa` on `node:22-alpine`)

---

## 2. Directory Layout

```text
LiftshareSa/
├── docs/                           # Project documentation
├── public/
│   ├── icons/                      # SVG app icons (192x192, 512x512)
│   ├── manifest.webmanifest        # PWA manifest (standalone display)
│   └── sw.js                       # Service worker (offline cache + push + notificationclick)
├── src/
│   ├── app/
│   │   ├── api/                    # REST API route handlers (Node runtime)
│   │   ├── admin/                  # Admin login (/admin/login) & console (/admin)
│   │   ├── billing/                # Driver pass checkout & payment history (/billing)
│   │   ├── messages/               # Seat requests inbox & chat threads (/messages/[id])
│   │   ├── post/                   # Post a ride page (redirects expired drivers to /billing?expired=1)
│   │   ├── privacy/                # POPIA privacy notice & data rights (/privacy)
│   │   ├── profile/                # User profile, push toggle, registration & POPIA actions (/profile)
│   │   └── trips/[id]/             # Trip details, route map & seat request form (/trips/[id])
│   ├── components/                 # Client components (AppShell, TripFeed, LocationMap, PushNotificationToggle, etc.)
│   └── lib/                        # Core server/shared libraries (db.ts, billing.ts, push.ts, passInfo.ts, location.ts, towns.ts, adminAuth.ts)
├── Dockerfile                      # Multi-stage standalone Next.js build
├── docker-compose.yml              # PostgreSQL 16 + LiftShare SA service definitions
└── .env.example                    # Non-secret template of environment variables
```

---

## 3. PostgreSQL Schema (`src/lib/db.ts`)

Schema initialization runs idempotently on first DB access via `ensureDbInitialized()`:

| Table | Purpose |
| :--- | :--- |
| `users` | User accounts, SA phone, verification flags, vehicle metadata (`vehicle_make`, `vehicle_model`, `vehicle_color`, `vehicle_plate`), driver pass state (`is_driver`, `driver_plan`, `driver_pass_until`, `trial_used`), and POPIA metadata (`popia_consent_at`, `popia_consent_version`, `deletion_requested_at`, `deletion_reason`). |
| `trips` | Published lifts with origin, destination, date/time, optional return trip, seat counts, fixed/negotiable pricing, pickup coordinates (`pickup_lat`, `pickup_lng`), and destination coordinates (`dest_lat`, `dest_lng`). |
| `ride_requests` | Passenger seat bookings linked to `trips` and `users`, tracking status (`pending`, `confirmed`, `declined`, `cancelled`) and `agreed_fee`. |
| `messages` | In-app chat messages per `ride_request`, supporting system events and shared live GPS pins (`location_lat`, `location_lng`, `location_label`). |
| `payments` | Driver pass payment ledger (`payfast`, `eft`, `admin`), storing unique reference, `plan_id`, `amount_zar`, `status`, and `paid_at`. |
| `popia_erasure_requests` | Section 24 deletion queue + immutable non-PII compliance audit summary retained after user erasure. |
| `app_settings` | Key/value store (including auto-generated VAPID `vapid_public_key` and `vapid_private_key`). |
| `push_subscriptions` | Per-user Web Push endpoints (`endpoint` UNIQUE, `p256dh`, `auth`, `user_agent`) with `ON DELETE CASCADE` on `users(id)`. |

---

## 4. GPS & Leaflet Architecture (`src/lib/location.ts`, `src/components/LocationMap.tsx`)

- Coordinates and curated public pickup landmarks for **30 South African cities and towns** live in `src/lib/location.ts` and `src/lib/towns.ts`.
- `LocationMap` dynamically imports `LeafletMapInner` (`ssr: false`) and supports three modes:
  - **`feed`:** Plots matching upcoming trips on an interactive map.
  - **`picker`:** Draggable pickup pin + landmark quick-selection + browser GPS lookup on `/post`.
  - **`route`:** Origin/destination markers, route polyline, distance calculation (`haversineKm`), and Google Maps `"Navigate to Pickup"` deep link on `/trips/[id]`.

---

## 5. Web Push Architecture (`src/lib/push.ts`, `public/sw.js`)

1. **VAPID Keys:** Loaded from `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` environment variables, or automatically generated via `webpush.generateVAPIDKeys()` and persisted in `app_settings`. Private keys never leave the server.
2. **Subscription Lifecycle:** Users toggle alerts via `<PushNotificationToggle />` in the header (`variant="icon"`) or Profile (`variant="card"`). Browser `PushManager` subscriptions are stored in `push_subscriptions` (`POST /api/push/subscribe`).
3. **Delivery & Cleanup:** Event routes call `notifyUserAsync(userId, payload)` non-blockingly. Dead endpoints returning HTTP `404` or `410` from push services are automatically removed from `push_subscriptions`.
4. **Notification Click:** `public/sw.js` opens or navigates the PWA directly to the relevant thread (`/messages/[id]`) or `/post`.

---

## 6. Responsive Layout & Scrolling (`src/app/globals.css`)

- Uses `100dvh` (`min-h-[100dvh]`) and `viewportFit: 'cover'` with `.pt-safe` / `.pb-safe` safe-area padding for notched devices and standalone PWAs.
- Prevents unintended page-wide sideways shift (`overflow-x: clip` on `html, body`) while enabling deliberate swipe/scroll containers:
  - `.scroll-x-strip` for horizontal corridor chips, pickup landmark presets, and compact mobile Admin button rows.
  - `.scroll-y-panel` for chat threads (`max-h-[52dvh]`), demo account dropdowns (`max-h-[55dvh]`), modals (`max-h-[88dvh]`), billing history, and Admin management lists.
