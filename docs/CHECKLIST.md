# Final checklist

## Built
Landing page (gallery, offers, per-shirt color/size, searchable 69 wilayas + 1,541 communes, home/office delivery, live summary, sticky mobile button) · order API with server-side pricing · thank-you page + pre-filled WhatsApp · admin (overview with charts, orders with search/filters/pagination/CSV, order detail with status + notes + sync retry, product + image upload, offers, delivery prices, settings) · Supabase schema, RLS, seeds · Google Sheets sync with retry · Meta Pixel + Conversions API · docs.

## Tested here (automated)
- `npm run typecheck` ✔ · `npm run build` ✔ (production build) · `npm test` 9/9 ✔
- `npm run test:db` 39/39 ✔ — real PostgreSQL (PGlite): all migrations apply; totals computed server-side; idempotency; duplicate guard; rate limit; invalid commune / variant / unavailable delivery rejected; anonymous users cannot read/insert orders; non-admin users see nothing; admin can manage.
- Running server smoke test ✔: pages 200, `/admin` redirects to login, API validation/honeypot/cross-origin/rate-limit, cron needs secret.
- Visual check of the landing page on mobile (390px) and desktop ✔.

## NOT tested (needs your accounts — do not assume it works until you do)
Real Supabase project + migrations · admin login · image upload to Storage · real order end-to-end · Google Sheets sync · Meta events in Events Manager · Vercel deployment · WhatsApp number.

## You must provide
| Where | What |
|---|---|
| **GitHub** | create private repo, push the code |
| **Supabase** | project; run the 7 SQL files; create admin user + `create-admin.sql`; disable public sign-ups; set Site URL / redirect URLs |
| **Vercel** | import repo; env vars `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`; (+ Google / Meta vars); domain |
| **Google** | Sheets API enabled, service account + key, spreadsheet shared with it |
| **Meta Events Manager** | Pixel ID (and optional Conversions API token); verify events |
| **Admin → Settings** | WhatsApp number, phone, Pixel ID, Sheet ID |
| **Admin → Delivery** | prices for wilayas still empty (38–42, 51, 59–69) |

## Decisions to confirm
1. **Prices:** your product image shows 1 shirt = 1300 DZD; the store uses **1800** as you specified. The image is cropped so its prices are not shown.
2. **Sizes:** your spec says S–XXL, your size chart shows M–XXXL (no S). Default is S–XXL; the size guide has no weight for S. Enable XXXL or remove S in *Admin → Product*.
3. **FAQ** says payment is **cash on delivery** — an assumption. Edit `data/faq.ts` if wrong.
4. **Benefit wording** is conservative and based only on your product images — review `app/page.tsx`.
5. **Delivery type:** the price list has home *and* office prices, so the form asks which one (extra to your brief).
6. The original product page could not be opened from the build environment; nothing was copied from it.

## الشحن والإشعارات (ملحق)
- [ ] تطبيق `20250101000700_shipping_notifications.sql` (ملف الترقية)
- [ ] `ECOTRACK_API_TOKEN` + رابط الشركة + «اختبار الاتصال» ناجح
- [ ] طلبية تجريبية: إرسال ← مصادقة ← ملصق ← تحديث الحالة
- [ ] `TELEGRAM_BOT_TOKEN` + اكتشاف المحادثة + رسالة اختبار
- [ ] رمز اختبار Meta ← «حدث تجريبي» يظهر في Test events ← ثم احذف الرمز عند الإطلاق

## الزوار (إحصائيات)
- [ ] تطبيق `UPGRADE_visits.sql` في Supabase
- [ ] بعد النشر: افتح الموقع من هاتفك ثم تحقق من صفحة «الزوار» (الولاية تأتي من ترويسات Vercel، لا تعمل محلياً)
