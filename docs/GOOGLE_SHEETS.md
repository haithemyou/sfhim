# Google Sheets setup

Every saved order is appended to a spreadsheet by the **server** using a Google *service account* (a robot account). Credentials never reach the browser.

## 1. Create the spreadsheet
1. sheets.google.com → blank spreadsheet, name it e.g. "Slim orders".
2. Copy the id from its URL: `https://docs.google.com/spreadsheets/d/`**`THIS_PART`**`/edit`.
   (You can leave the sheet empty — the header row is written automatically.)

## 2. Create the service account
1. console.cloud.google.com → create/select a project.
2. **APIs & Services → Library →** search **Google Sheets API → Enable**.
3. **APIs & Services → Credentials → Create credentials → Service account** → name it → Done.
4. Open the service account → **Keys → Add key → Create new key → JSON** → a file downloads. Keep it private.

## 3. Share the spreadsheet with the robot
In the spreadsheet click **Share** and add the service account e-mail (`client_email` in the JSON, ends with `iam.gserviceaccount.com`) as **Editor**.

## 4. Add the variables (Vercel → Settings → Environment Variables, and `.env.local`)
```
GOOGLE_SERVICE_ACCOUNT_EMAIL=<client_email from the JSON>
GOOGLE_PRIVATE_KEY="<private_key from the JSON, in double quotes, keep the \n characters>"
GOOGLE_SHEETS_SPREADSHEET_ID=<id>        # or set it in /admin/settings
```
Redeploy after changing variables.

## 5. Test
`/admin/settings` → **اختبار الاتصال**. It must say the connection succeeded and the header row appears in the sheet. Then place a test order: a row should appear within seconds.

## Columns written
Order Number · Date · Customer Name · Phone Number · Wilaya · Municipality · Offer · Quantity · Shirt 1/2/3 Color + Size · Product Price · Delivery Price · Final Total · Order Status · Delivery Type.
When you change an order's status in the dashboard the **Order Status** cell is updated too.

## Reliability
- The order is saved in Supabase **first**. If Google is down or misconfigured the order is kept and marked **failed**.
- Retries: daily automatic cron (`/api/cron/sheets-retry`, needs `CRON_SECRET`), the *Retry* button on each order, and *مزامنة كل الطلبات غير المتزامنة* in Settings / Overview.
- No duplicates: before appending, the sync looks for the order number in column A.
- Do not sort/delete column A values or insert columns before it; you may add your own columns after column S.

## Common errors (shown on the order page)
| Message | Meaning |
|---|---|
| `403` | Sheet not shared with the service-account e-mail as Editor |
| `404` | Wrong spreadsheet id |
| `invalid_grant` / key errors | `GOOGLE_PRIVATE_KEY` pasted incorrectly (must keep `\n`, wrapped in quotes) |
