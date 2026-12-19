# Deployment guide (GitHub → Supabase → Vercel)

You need free accounts on **GitHub**, **Supabase** and **Vercel**, plus Node.js 20+ and Git on your computer.

## 1. Create the GitHub repository

1. github.com → **New repository** → name `slim-store` → **Private** → *do not* add README/.gitignore → Create.
2. In the project folder:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<your-user>/slim-store.git
   git push -u origin main
   ```
   `.gitignore` already excludes `.env*` (except `.env.example`) so no secret is uploaded. **Check:** `git status` must never list `.env.local`.

## 2. Create the Supabase project

1. supabase.com → **New project** (choose a region close to Algeria, e.g. Frankfurt/Paris). Save the database password.
2. **Project Settings → API** (or *API Keys*): copy
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon` / **publishable** key → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `service_role` / **secret** key → `SUPABASE_SECRET_KEY` (secret!)

## 3. Apply the database migrations

**Option A — easiest (no tools):** Supabase Dashboard → **SQL Editor** → *New query*. Open each file from `supabase/migrations/` **in this order**, paste, press **Run**:

1. `20250101000100_schema.sql`
2. `20250101000200_functions_rls.sql`
3. `20250101000250_admin_stats.sql`
4. `20250101000300_seed_locations.sql`  (large: 69 wilayas + 1,541 communes — if the editor complains about size, run it in two halves)
5. `20250101000400_seed_delivery.sql`
6. `20250101000500_seed_catalog.sql`
7. `20250101000600_storage.sql`

**Option B — Supabase CLI:**
```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Check: **Table Editor** shows `wilayas` (69 rows), `communes` (1541), `delivery_prices` (69), `offers` (3: 1800 / 2400 / 3200).

## 4. Create the administrator

1. **Authentication → Users → Add user → Create new user**: your email + a strong password, tick **Auto Confirm User**.
2. **SQL Editor**: run `supabase/create-admin.sql` after replacing the email (or locally: `npm run create-admin -- you@mail.com "password"` with `.env.local` filled).
3. **Authentication → Sign In / Providers → Email**: turn **OFF** "Allow new users to sign up" (there must be no public registration).
4. **Authentication → URL Configuration**: *Site URL* = your final domain (e.g. `https://slim-store.vercel.app`); add `https://*.vercel.app/**` and `http://localhost:3000/**` to *Redirect URLs*.

## 5. Connect Vercel

1. vercel.com → **Add New → Project** → import the GitHub repo (Framework: Next.js, nothing else to change).
2. **Environment Variables** (Production + Preview), copy from `.env.example`:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `CRON_SECRET` (any long random string). Add the Google / Meta variables later when ready.
3. **Deploy.** Every push to `main` deploys to production automatically; every other branch / pull request gets a **preview deployment**.

## 6. First login & setup (in the website)

1. Open `https://<your-domain>/admin/login` and sign in.
2. **Settings:** store name, **WhatsApp number**, phone, Pixel ID, Google Sheet ID → Save.
3. **Delivery prices:** wilayas without prices are disabled (38–42, 51, 59–69 at the time of writing) — enter prices, tick *active*.
4. **Product:** upload/reorder images, check sizes (S–XXL by default; XXXL available).
5. Place a **test order** on the site, confirm it appears in *Orders*, then set it to *cancelled* or delete test data.

## 7. Custom domain

Vercel → Project → **Settings → Domains → Add** → follow the DNS instructions at your registrar. Then update Supabase **Site URL** and set `NEXT_PUBLIC_SITE_URL=https://yourdomain.com` (used for social-share images) and redeploy.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Yellow "preview mode" notice on the live site | Supabase variables missing/wrong, or migrations not applied. Fix, then wait 60 s or redeploy. |
| "المتجر غير مهيأ بعد" when ordering | `SUPABASE_SECRET_KEY` missing in Vercel. |
| Cannot log in | Is the user in `admin_profiles`? Run `create-admin.sql`. |
| Order saved but Sheets status "failed" | See `docs/GOOGLE_SHEETS.md`; use *Retry* in the order page. |
