# LiftShare SA

**Nationwide South Africa Ride-Sharing & Fuel Cost-Sharing PWA** — a subsidiary of **ClubRugbyTickets (Pty) Ltd**.

LiftShare SA connects verified private car owners already travelling between South African towns and cities with passengers going the same way to fairly split petrol and running costs (NLTA bona fide lift club model).

---

## Key Features

- **Nationwide SA Coverage:** Pre-seeded coordinates and pickup landmarks across 30 major South African cities and towns (Western Cape, Gauteng, KwaZulu-Natal, Eastern Cape, Free State, Limpopo, Mpumalanga, North West, Northern Cape).
- **Interactive GPS & Maps (OpenStreetMap / Leaflet):**
  - **"Near Me"** GPS detection with distance filtering & `"Nearest pickup"` sorting on the trip feed.
  - **List / Map toggle** on `/` and draggable **Pickup Pin** + landmark quick-picks on `/post`.
  - **Route Map + "Navigate to Pickup"** (Google Maps handoff) on `/trips/[id]`, plus one-tap **Live GPS Pin** sharing inside ride chat (`/messages/[id]`).
- **Driver Membership & Automated Pass Lifecycle:**
  - **100% Free for Passengers** — no booking fees to browse, request seats, or chat.
  - **7-Day Free Driver Pass** for new driver registrations.
  - **Automatic Passenger Downgrade on Expiry:** When a driver's 7-day free pass or paid pass expires, the account automatically switches to **Passenger** (preserving saved vehicle details) and `/post` redirects to `/billing?expired=1`.
  - **Automatic Driver Reactivation on Payment:** Choosing **R100 Monthly Unlimited (30d)** or **R30 7-Day Pass (7d)** via **PayFast** or **Manual EFT** immediately switches the account back to **Driver** as soon as payment completes.
- **Lock-Screen Web Push Notifications:** Real-time browser/PWA alerts via VAPID (`web-push` + `/sw.js`) for seat requests, confirmations/declines, fuel fee updates, chat messages/GPS pins, and driver pass activations.
- **Facebook Page Auto-Publishing:** Optional Meta Graph API publishing of POPIA-safe ride summaries to your LiftShare SA Facebook Page, dynamic Open Graph `/trips/[id]` previews, automatic `[FULL]`/cancellation/POPIA post sync, and 1-click Admin post copy/publish.
- **POPIA Compliance (Act 4 of 2013):** Explicit registration consent, `/privacy` notice under ClubRugbyTickets (Pty) Ltd, Section 23 JSON data export (`/api/popia/export`), and Section 24 user erasure workflow with Admin audit trail.
- **Admin Console (`/admin/login`, `/admin`):** Driver pass controls, Manual EFT approvals, and POPIA erasure management.
- **Responsive Mobile-First PWA:** Safe-area insets, single-column/multi-column responsive grids, and touch-friendly horizontal/vertical scroll panels.

---

## Quick Start (Docker + PostgreSQL)

1. Copy `.env.example` to `.env` and fill in strong passwords/credentials:
   ```bash
   cp .env.example .env
   ```
2. Build and start PostgreSQL 16 + Next.js standalone containers:
   ```bash
   docker compose up -d --build
   ```
3. Open `http://localhost:3000` (Admin Console at `http://localhost:3000/admin/login`).

---

## Documentation (`docs/`)

- [Architecture & Database Schema](docs/ARCHITECTURE.md) — Stack, directory layout, PostgreSQL schema, GPS/Leaflet maps, Web Push internals, and responsive CSS patterns.
- [API Reference](docs/API_REFERENCE.md) — Complete REST endpoint catalogue, auth rules, and payloads.
- [Billing, 7-Day Driver Pass & PayFast](docs/BILLING_AND_DRIVER_PASS.md) — Automated Passenger downgrade / Driver restoration lifecycle and PayFast Sandbox vs. Live setup.
- [POPIA Compliance Guide](docs/POPIA_COMPLIANCE.md) — Act 4 of 2013 consent, export, safe erasure, and audit trail design.
- [Facebook Page Auto-Publishing](docs/FACEBOOK_PAGE_INTEGRATION.md) — Meta Graph API setup, Open Graph previews, and POPIA-safe Page sync.
- [Production Deployment & Play Store TWA](docs/DEPLOYMENT_AND_PLAYSTORE.md) — Generic Nginx + Let's Encrypt HTTPS checklist and Google Play Store TWA requirements.
