# Meta Pixel setup

## 1. Where to enter the Pixel ID
Either: `/admin/settings` → **Pixel ID** (digits only) → Save (takes effect within ~1 minute),
or: environment variable `NEXT_PUBLIC_META_PIXEL_ID` in Vercel (redeploy).
Find the ID in **Meta Events Manager → Data sources → your Pixel/Dataset**.

## 2. Events
| Event | When it fires | From |
|---|---|---|
| `PageView` | every page load | browser |
| `ViewContent` | product page viewed | browser |
| `AddToCart` | customer picks an offer (once per offer) | browser |
| `InitiateCheckout` | customer starts filling the order form (once) | browser |
| `Lead` | an order was **actually saved** | browser + server (same `event_id` = order id → de-duplicated) |
| `Purchase` | you move the order to the status chosen in Settings (default **تم التسليم**) | **server only**, once per order |

`Purchase` is intentionally *not* fired on the thank-you page. Value = final total, currency `DZD`.

## 3. Conversions API (optional, recommended)
1. Events Manager → your Pixel → **Settings → Conversions API → Generate access token**.
2. Add `META_ACCESS_TOKEN` in Vercel (server secret — never in code). Redeploy.
3. Only a **SHA-256 hash of the phone number** plus technical matching fields (IP, user-agent, `_fbp`/`_fbc` cookies) are sent. No name, address or order contents.

## 4. Test
1. Events Manager → **Test events** → copy the *Test event code* → set `META_TEST_EVENT_CODE` temporarily (or just use the browser tab below).
2. Open your site in the browser tab shown there ("Open website"), then: view page (PageView + ViewContent), choose an offer (AddToCart), start typing in the form (InitiateCheckout), submit an order (Lead — shown once, marked *Deduplicated* when both browser and server events arrive).
3. In `/admin/orders/<id>` mark the order delivered → a server `Purchase` appears.
4. Remove `META_TEST_EVENT_CODE` afterwards.
Chrome extension **Meta Pixel Helper** is handy for the browser events.

## Privacy
The site does not show a cookie banner. If your audience/regulation requires consent before tracking, add a consent banner before loading the pixel (`components/MetaPixel.tsx`).
