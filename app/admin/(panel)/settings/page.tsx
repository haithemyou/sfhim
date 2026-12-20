import { requireAdmin } from "@/lib/auth";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import { sheetsCredentialsConfigured } from "@/lib/sheets";
import { metaServerConfigured } from "@/lib/meta";
import ActionForm from "@/components/admin/ActionForm";
import { PageTitle } from "@/components/admin/ui";
import { retryAllSync } from "../orders/actions";
import { telegramTokenConfigured } from "@/lib/telegram";
import { ecotrackTokenConfigured } from "@/lib/ecotrack";
import { detectTelegramChat, saveSettings, testMetaEvent, testSheets, testTelegram } from "./actions";

export default async function SettingsPage() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("store_settings").select("key,value");
  const s = Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as Record<string, string>;

  const checks = [
    { ok: hasSupabaseServiceEnv(), label: "SUPABASE_SECRET_KEY (مطلوب لحفظ الطلبات)" },
    { ok: sheetsCredentialsConfigured(), label: "حساب Google (GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_PRIVATE_KEY)" },
    { ok: !!(s.sheets_spreadsheet_id || process.env.GOOGLE_SHEETS_SPREADSHEET_ID), label: "معرّف جدول Google" },
    { ok: !!(s.meta_pixel_id || process.env.NEXT_PUBLIC_META_PIXEL_ID), label: "معرّف Meta Pixel" },
    { ok: metaServerConfigured(), label: "META_ACCESS_TOKEN (اختياري — Conversions API)" },
    { ok: telegramTokenConfigured(), label: "TELEGRAM_BOT_TOKEN (إشعارات الطلبات)" },
    { ok: ecotrackTokenConfigured(), label: "ECOTRACK_API_TOKEN (شركة التوصيل)" },
    { ok: !!process.env.CRON_SECRET, label: "CRON_SECRET (إعادة مزامنة تلقائية يومية)" },
  ];

  return (
    <>
      <PageTitle title="الإعدادات" />
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2">
          <ActionForm action={saveSettings} submitLabel="حفظ الإعدادات">
            <h2 className="mb-3 text-lg font-extrabold">معلومات المتجر</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="اسم المتجر" name="store_name" def={s.store_name} />
              <Input label="رقم واتساب" name="whatsapp_number" def={s.whatsapp_number} ph="0550123456" ltr hint="يُستعمل في أزرار واتساب وصفحة الشكر" />
              <Input label="هاتف التواصل" name="contact_phone" def={s.contact_phone} ltr />
              <Input label="البريد الإلكتروني" name="contact_email" def={s.contact_email} ltr />
              <div className="sm:col-span-2"><Input label="العنوان" name="contact_address" def={s.contact_address} /></div>
            </div>

            <h2 className="mb-3 mt-8 text-lg font-extrabold">Meta Pixel</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Pixel ID" name="meta_pixel_id" def={s.meta_pixel_id} ltr ph="1234567890123456" />
              <label className="block text-sm font-bold">إرسال حدث Purchase عند الحالة
                <select name="meta_purchase_event" defaultValue={s.meta_purchase_event || "delivered"} className="field mt-1.5">
                  <option value="delivered">تم التسليم (موصى به)</option>
                  <option value="confirmed">مؤكد</option>
                </select>
              </label>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="meta_capi_enabled" defaultChecked={s.meta_capi_enabled !== "false"} className="h-5 w-5" /> تفعيل Conversions API (من الخادم)</label>
              <Input label="رمز اختبار الأحداث (Test Event Code)" name="meta_test_event_code" def={s.meta_test_event_code} ltr ph="TEST12345" hint="من Events Manager ← Test events. أثناء وجوده تُرسَل أحداث الخادم كأحداث اختبار — احذفه عند الإطلاق الفعلي." />
            </div>

            <h2 className="mb-3 mt-8 text-lg font-extrabold">إشعارات Telegram</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2 font-bold sm:col-span-2"><input type="checkbox" name="telegram_enabled" defaultChecked={s.telegram_enabled === "true"} className="h-5 w-5" /> إشعار عند كل طلبية جديدة</label>
              <Input label="معرّف المحادثة (Chat ID)" name="telegram_chat_id" def={s.telegram_chat_id} ltr ph="123456789" hint="اتركه فارغاً واستعمل «اكتشاف تلقائي» أدناه." />
            </div>

            <h2 className="mb-3 mt-8 text-lg font-extrabold">Google Sheets</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2"><Input label="معرّف الجدول (Spreadsheet ID) أو رابطه" name="sheets_spreadsheet_id" def={s.sheets_spreadsheet_id} ltr ph="https://docs.google.com/spreadsheets/d/…" /></div>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="sheets_enabled" defaultChecked={s.sheets_enabled !== "false"} className="h-5 w-5" /> تفعيل المزامنة التلقائية</label>
            </div>
            <p className="mt-2 text-xs text-slate-500">بيانات حساب Google السرية تُضاف في متغيرات البيئة فقط، ولا تُحفظ هنا أبداً.</p>
          </ActionForm>
        </section>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-3 text-lg font-extrabold">حالة التكاملات</h2>
            <ul className="space-y-2 text-sm">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2">
                  <span className={`mt-0.5 font-black ${c.ok ? "text-green-600" : "text-amber-600"}`}>{c.ok ? "✓" : "○"}</span>
                  <span className={c.ok ? "" : "text-slate-500"}>{c.label}</span>
                </li>
              ))}
            </ul>
          </section>
          <section className="card space-y-4 p-5">
            <h2 className="text-lg font-extrabold">أدوات Telegram</h2>
            <p className="text-xs text-slate-500">أنشئ بوتاً عبر @BotFather، أضف التوكن في Vercel، افتح البوت واضغط Start، ثم اضغط «اكتشاف تلقائي».</p>
            <ActionForm action={detectTelegramChat} submitLabel="اكتشاف تلقائي للمحادثة" submitClassName="btn-ghost !py-2 text-sm" />
            <ActionForm action={testTelegram} submitLabel="إرسال رسالة اختبار" submitClassName="btn-ghost !py-2 text-sm" />
          </section>
          <section className="card space-y-4 p-5">
            <h2 className="text-lg font-extrabold">اختبار Meta</h2>
            <ActionForm action={testMetaEvent} submitLabel="إرسال حدث تجريبي" submitClassName="btn-ghost !py-2 text-sm" />
          </section>
          <section className="card space-y-4 p-5">
            <h2 className="text-lg font-extrabold">أدوات Google Sheets</h2>
            <ActionForm action={testSheets} submitLabel="اختبار الاتصال" submitClassName="btn-ghost !py-2 text-sm" />
            <ActionForm action={retryAllSync} submitLabel="مزامنة كل الطلبات غير المتزامنة" submitClassName="btn-ghost !py-2 text-sm" />
          </section>
        </div>
      </div>
    </>
  );
}

function Input({ label, name, def, ph, ltr, hint }: { label: string; name: string; def?: string; ph?: string; ltr?: boolean; hint?: string }) {
  return (
    <label className="block text-sm font-bold">{label}
      <input name={name} defaultValue={def ?? ""} placeholder={ph} dir={ltr ? "ltr" : undefined} className={`field mt-1.5 ${ltr ? "text-right" : ""}`} />
      {hint && <span className="mt-1 block text-xs font-normal text-slate-500">{hint}</span>}
    </label>
  );
}
