# Slim For Him — متجر قميص Slim'N Lift (الجزائر)

Arabic / RTL one-product store with a secure admin dashboard.
**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · Supabase (PostgreSQL, Auth, Storage) · Vercel · Google Sheets API · Meta Pixel + Conversions API.

## What is inside

| Area | Where |
|---|---|
| Landing page (`/`), thank-you page (`/thank-you`) | `app/page.tsx`, `app/thank-you`, `components/` |
| Order API (server-side pricing, validation, rate limit) | `app/api/orders/route.ts` → SQL function `create_order` |
| Admin (`/admin`): overview, orders (+CSV), product, offers, delivery, settings | `app/admin/(panel)/…` |
| Database schema, RLS, seeds | `supabase/migrations/*.sql` |
| 69 wilayas + 1,541 communes | `data/*.json`, `public/data/communes/*.json`, seeded in SQL |
| Google Sheets sync + retry queue | `lib/sheets.ts`, `lib/order-sync.ts`, `app/api/cron/sheets-retry` |
| Meta Pixel / Conversions API | `components/MetaPixel.tsx`, `lib/meta-client.ts`, `lib/meta.ts` |
| Tests | `tests/` (logic), `scripts/test-db.ts` (database + RLS) |

## Guides (read in this order)

1. [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — GitHub → Supabase → Vercel, step by step
2. [docs/GOOGLE_SHEETS.md](docs/GOOGLE_SHEETS.md)
3. [docs/META_PIXEL.md](docs/META_PIXEL.md)
4. [docs/CHECKLIST.md](docs/CHECKLIST.md) — what is built / tested / what you must do

## Local development

```bash
npm install
cp .env.example .env.local     # fill in the Supabase values
npm run dev                    # http://localhost:3000
```
Without Supabase variables the page runs in **preview mode** (default data, orders disabled, yellow notice shown).

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm run typecheck` | TypeScript |
| `npm test` | logic tests (pricing, phone validation, WhatsApp text, CSV safety, data completeness) |
| `npm run test:db` | applies all migrations in an in-memory PostgreSQL and tests `create_order` + Row Level Security |
| `npm run create-admin -- you@mail.com "password"` | create an administrator (uses `.env.local`) |
| `npm run gen:data` | regenerates location data / SQL seeds (edit delivery prices in the script only for the *initial* seed; day-to-day use `/admin/delivery`) |

## Environment variables

See [.env.example](.env.example). **Public** (safe in the browser): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_META_PIXEL_ID`.
**Server-only secrets:** `SUPABASE_SECRET_KEY`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_SHEETS_SPREADSHEET_ID`, `META_ACCESS_TOKEN`, `CRON_SECRET`.

## How the key rules are enforced

- **Prices are never trusted from the browser.** The API sends only offer id, colors/sizes and customer data. The SQL function `create_order` reads the offer price and the wilaya delivery price from the database and computes `final = offer + delivery` in one transaction. A DB constraint also enforces `final_total = product_total + delivery_price`.
- **Public visitors cannot read orders.** `orders` / `order_items` have RLS enabled, no anonymous grants and no public policies; only users listed in `admin_profiles` can read/update. Orders are inserted only through `create_order`, callable only with the service role (server-side).
- **No public admin registration.** Admins are created by you (SQL or `npm run create-admin`); disable sign-ups in Supabase Auth.
- **Duplicates:** the same browser token is idempotent; same phone + offer + wilaya within 10 minutes returns the existing order; per-IP limit (hashed IP) of 10 orders/hour in the database plus a short in-memory limiter.
- **Google Sheets failures never lose an order.** The order is saved first; the sync runs afterwards, records `pending / synced / failed`, is retried daily by cron and from the admin dashboard, and never writes the same order number twice.
- **Meta events:** `ViewContent`, `AddToCart` (offer selection), `InitiateCheckout` (first form interaction), `Lead` (order saved; same `event_id` browser + server). `Purchase` is sent **only from the server** when you move an order to the status chosen in Settings (default *delivered*), at most once per order — never because someone opened the thank-you page.

## Delivery prices

Each wilaya has a **home** price and an **office** price (`delivery_prices.home_price`, `office_price`; empty = not available) and an on/off switch. The customer chooses home/office delivery in the form. Edit everything in **/admin/delivery**.

## Customising text

- FAQ: `data/faq.ts`
- Benefits / hero copy: `app/page.tsx`
- Size guide weights: `lib/constants.ts` (`SIZE_GUIDE`)

## الشحن (Ecotrack) والإشعارات (Telegram)
راجع `docs/ECOTRACK.md` و `docs/TELEGRAM.md`. متغيرات البيئة الجديدة: `ECOTRACK_API_TOKEN`, `TELEGRAM_BOT_TOKEN`, (اختياري) `TELEGRAM_CHAT_ID`.
