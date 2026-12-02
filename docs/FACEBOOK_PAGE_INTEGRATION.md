# Facebook Page Auto-Publishing Integration

LiftShare SA automatically formats and publishes POPIA-safe ride listings to the official **LiftShare SA Facebook Page** via the **Meta Graph API**, with Open Graph rich link previews for every `/trips/[id]` URL.

---

## 1. How the Integration Works

1. **Driver Opt-In (`/post`):**
   - Drivers see a **"Share to LiftShare SA Facebook Page"** checkbox (enabled by default).
   - Selection is persisted in PostgreSQL (`trips.share_to_facebook`).
2. **Automatic Graph API Publish (`POST /api/trips`):**
   - When `FACEBOOK_PAGE_ID` and `FACEBOOK_PAGE_ACCESS_TOKEN` are configured, `publishTripToFacebookAsync(trip)` posts the formatted listing to `POST https://graph.facebook.com/v21.0/{PAGE_ID}/feed` and saves `facebook_post_id` + `facebook_posted_at` on the trip row.
   - When unconfigured locally, it safely skips external network calls while still supporting Admin dry-run previews and one-click **"Copy FB Post"** in `/admin`.
3. **POPIA Privacy Guardrails:**
   - Posts **only** contain route, date/time, driver first name + verification badge, seat availability, fuel share, general pickup area, and the `/trips/[id]` link.
   - Phone numbers, full surnames, and license plates are **never** sent to Facebook or Open Graph meta tags.
4. **Automatic Status Sync, Cancellation & POPIA Cleanup:**
   - **Seats Full / Freed (`PATCH /api/requests/[id]`):** Updates the Facebook post text to `[FULL]` when `seatsAvailable === 0` (or back to active availability if cancelled).
   - **Trip Cancelled (`DELETE /api/trips/[id]`):** Deletes the linked Facebook post via `DELETE https://graph.facebook.com/v21.0/{postId}`.
   - **POPIA User Erasure (`/api/admin/users/[id]`, `/api/admin/popia/[id]`):** Collects the user's `facebook_post_id` values before deleting DB rows and removes those posts from Facebook asynchronously.
5. **Open Graph Rich Cards (`/trips/[id]`):**
   - `generateMetadata` renders `og:title`, `og:description`, `og:type`, `og:url`, and Twitter card metadata for every trip page.

---

## 2. Production Setup (ClubRugbyTickets (Pty) Ltd Meta Business Portfolio)

1. Create the **LiftShare SA** Facebook Page inside your **ClubRugbyTickets (Pty) Ltd** Meta Business Portfolio (`business.facebook.com`).
2. Create a **Business** Meta Developer App (`developers.facebook.com`) connected to that Business Portfolio.
3. Under **Business Settings → System Users**, create a System User, assign it Full Control of the **LiftShare SA** Page, and generate a permanent token with:
   - `pages_manage_posts`
   - `pages_read_engagement`
4. Set these environment variables in your production server `.env` (never commit secrets to git):
   ```env
   APP_URL=https://www.liftshare-sa.co.za
   FACEBOOK_PAGE_ID=<YOUR_NUMERIC_PAGE_ID>
   FACEBOOK_PAGE_ACCESS_TOKEN=<YOUR_SYSTEM_USER_PAGE_TOKEN>
   FACEBOOK_PAGE_URL=https://www.facebook.com/<YOUR_PAGE_SLUG>
   FACEBOOK_GRAPH_VERSION=v21.0
   ```
5. After deploying HTTPS on `https://www.liftshare-sa.co.za`, test a `/trips/<id>` URL in the **Meta Sharing Debugger** (`https://developers.facebook.com/tools/debug/`) to verify rich link card rendering.
6. Use the **Facebook Page Auto-Post** card inside `/admin` to copy formatted posts into local town lift-club Groups or retry/trigger Page publishing for any trip.

---

## 3. Local Windows Docker Setup (DPAPI Encrypted Token Store)

To avoid keeping plaintext Facebook tokens on disk in local `.env` files:

1. Save your token encrypted with Windows DPAPI (stored outside the repo under `%LOCALAPPDATA%\LiftShareSA\`):
   ```powershell
   .\scripts\set-facebook-secret.ps1 -PageId "<YOUR_PAGE_ID>"
   ```
2. Start or rebuild Docker with the encrypted token injected into container memory:
   ```powershell
   .\scripts\start-docker-with-secrets.ps1
   # Or with rebuild:
   .\scripts\start-docker-with-secrets.ps1 -Build
   ```
