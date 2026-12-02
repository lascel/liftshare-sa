# Production Deployment & Google Play Store (TWA) Guide

This guide describes deploying LiftShare SA onto a Debian/Ubuntu Linux VPS with Docker Compose, Nginx, and Let's Encrypt HTTPS, plus preparing the Trusted Web Activity (TWA) package for Google Play Store.

> **Security Reminder:** Never store plaintext `.env` secrets, private keys, or live credentials in git. Configure `.env` directly on the production server.

---

## 1. Server Prerequisites

- Docker Engine + Docker Compose v2
- Nginx (host or containerised reverse proxy listening on ports `80` and `443`)
- Certbot (Let's Encrypt SSL certificates)
- Firewall (`ufw`) allowing `22/tcp`, `80/tcp`, and `443/tcp`, with `fail2ban` active on SSH
- DNS `A` records (`@` and `www`, e.g., `www.liftshare-sa.co.za`) pointing to `<YOUR_VPS_IP>`

---

## 2. Production Environment Setup (`.env` on Server)

Copy `.env.example` to `.env` on the server and populate strong production values:

```env
PORT=3000
TZ=Africa/Johannesburg
APP_URL=https://www.liftshare-sa.co.za

POSTGRES_USER=liftshare
POSTGRES_PASSWORD=<STRONG_DB_PASSWORD>
POSTGRES_DB=liftshare
DATABASE_URL=postgresql://liftshare:<STRONG_DB_PASSWORD>@postgres:5432/liftshare

ADMIN_USERNAME=admin
ADMIN_PASSWORD=<STRONG_ADMIN_PASSWORD>

PAYFAST_SANDBOX=false
PAYFAST_MERCHANT_ID=<LIVE_MERCHANT_ID>
PAYFAST_MERCHANT_KEY=<LIVE_MERCHANT_KEY>
PAYFAST_PASSPHRASE=<LIVE_PASSPHRASE>

BANK_NAME=Capitec Business / FNB
BANK_ACCOUNT_HOLDER=ClubRugbyTickets (Pty) Ltd (t/a LiftShare SA)
BANK_ACCOUNT_NUMBER=<REAL_ACCOUNT_NUMBER>
BANK_BRANCH_CODE=<BRANCH_CODE>
```

Leave `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` blank to let LiftShare SA generate and persist them in PostgreSQL (`app_settings`), or provide pre-generated VAPID keys via `.env`.

---

## 3. Reverse Proxy (Nginx) Requirements

When placing Nginx in front of `liftshare-sa:3000`:

1. **TLS & Redirects:** Terminate Let's Encrypt TLSv1.2/TLSv1.3 on port `443` and redirect port `80` to HTTPS (except `/.well-known/acme-challenge/`).
2. **Preserve Headers:** Forward `Host`, `X-Real-IP`, `X-Forwarded-For`, and `X-Forwarded-Proto`.
3. **Geolocation Header:** Include `Permissions-Policy "camera=(), microphone=(), geolocation=(self)"` — GPS features ("Near Me", pickup pins, live location sharing) require geolocation to be allowed for `'self'`.
4. **Content Security Policy (CSP):** Allow:
   - OpenStreetMap tiles (`img-src 'self' data: https://*.tile.openstreetmap.org`)
   - PayFast form submissions (`form-action 'self' https://www.payfast.co.za https://sandbox.payfast.co.za`)
5. **PayFast ITN:** Ensure `POST /api/payments/payfast/itn` reaches `liftshare-sa:3000` without aggressive rate-limit blocking.

---

## 4. Database Backups

Schedule a daily `pg_dump` cron job on the server against the `liftshare-postgres` container (e.g., retaining 14 days of compressed backups) before applying updates.

---

## 5. Google Play Store (TWA) Checklist

1. **Developer Account:** Register a Google Play Developer account as an **Organization** under **ClubRugbyTickets (Pty) Ltd**.
2. **PWA Assets:** Replace SVG icons in `public/manifest.webmanifest` with raster PNG icons (`192x192` and `512x512` maskable) alongside offline fallback handling in `public/sw.js`.
3. **Digital Asset Links:** Host `https://www.liftshare-sa.co.za/.well-known/assetlinks.json` containing your Play App Signing SHA-256 fingerprint so Chrome launches the app full-screen without an address bar.
4. **Auth & Billing Review Readiness:**
   - Replace the demo account switcher on `/profile` with production authentication (mobile OTP or email/password) before public submission.
   - Verify Google Play Payments Policy compliance for in-app driver pass purchases vs. web checkout before submission.
