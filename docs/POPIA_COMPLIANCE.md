# POPIA Compliance (Act 4 of 2013)

LiftShare SA processes personal and vehicle information in accordance with South Africa's **Protection of Personal Information Act (POPIA, Act 4 of 2013)**, under **ClubRugbyTickets (Pty) Ltd** as the responsible party.

---

## 1. Built-In Controls

| POPIA Principle / Right | Implementation | Location |
| :--- | :--- | :--- |
| **Notice & Transparency** | Dedicated privacy notice detailing data collected, purpose, retention, and contact rights. | `/privacy` (`src/app/privacy/page.tsx`) |
| **Explicit Consent** | Registration requires affirmative consent checkbox (`popiaConsent: true`), recording `popia_consent_at` ISO timestamp and `popia_consent_version` (`2026-v1`). | `/profile`, `POST /api/users` |
| **Section 23 — Access to Information** | Signed-in users can download a complete machine-readable JSON copy of their stored profile, vehicle, trips, ride requests, chat messages, and payment records at any time. | `GET /api/popia/export` |
| **Section 24 — Deletion / Erasure** | Drivers and passengers can submit an erasure request with an optional reason from `/profile`. | `POST /api/popia/erasure-request` |
| **Admin Review & Safe Erasure** | Administrators can execute queued POPIA requests or initiate direct erasure for any user in `/admin`. | `PATCH /api/admin/popia/[id]`, `DELETE /api/admin/users/[id]` |

---

## 2. Safe Erasure Transaction (`eraseUserPopiaData` in `src/lib/db.ts`)

When an administrator confirms erasure for `userId`, all deletion steps run atomically inside a PostgreSQL transaction (`BEGIN` ... `COMMIT`):

1. **Anonymize Payment Ledger:** Sets `user_id = NULL` and clears identifying notes in `payments` (`note = 'Payment record anonymized per POPIA erasure request'`) so financial tax/accounting amounts and references remain intact without PII.
2. **Delete Chat & Bookings:** Deletes all `messages` and `ride_requests` involving the user or their trips.
3. **Delete Trips:** Deletes all `trips` where `driver_id = userId`.
4. **Cascade Web Push Endpoints:** Removing the user automatically deletes all rows in `push_subscriptions` (`ON DELETE CASCADE`).
5. **Preserve Non-PII Audit Log:** Updates (or inserts into) `popia_erasure_requests` with `user_id = NULL`, `user_name_snapshot = '[Erased under POPIA]'`, `status = 'completed'`, `processed_at`, `processed_by`, and a summary count of purged records.
6. **Delete User Row:** Removes the record from `users`.
