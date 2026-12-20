"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import { ensureHeader, sheetsCredentialsConfigured } from "@/lib/sheets";
import { getSheetsConfig } from "@/lib/order-sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import { detectChatId, escapeHtml, sendTelegramMessage, telegramTokenConfigured } from "@/lib/telegram";
import { sendMetaEvent } from "@/lib/meta";
import { getMetaConfig } from "@/lib/order-sync";
import type { ActionState } from "@/components/admin/ActionForm";

const text = (fd: FormData, k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max);

export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };

  const pixel = text(fd, "meta_pixel_id", 30);
  if (pixel && !/^\d{5,20}$/.test(pixel)) return { error: "معرّف Pixel يجب أن يكون أرقاماً فقط." };
  const wa = text(fd, "whatsapp_number", 30);
  const waNorm = wa ? normalizeWhatsAppNumber(wa) : "";
  if (wa && !/^\d{9,15}$/.test(waNorm)) return { error: "رقم واتساب غير صالح. مثال: 0550123456 أو 213550123456" };
  const email = text(fd, "contact_email", 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "البريد الإلكتروني غير صالح." };
  const sheetId = text(fd, "sheets_spreadsheet_id", 200);
  // Accept a pasted full URL as well as the bare id.
  const sheetIdClean = sheetId.match(/\/d\/([\w-]+)/)?.[1] ?? sheetId;
  if (sheetIdClean && !/^[\w-]{20,}$/.test(sheetIdClean)) return { error: "معرّف جدول Google غير صالح." };
  const purchase = text(fd, "meta_purchase_event", 20);
  if (!["confirmed", "delivered"].includes(purchase)) return { error: "حالة حدث Purchase غير صالحة." };

  const chatId = text(fd, "telegram_chat_id", 30);
  if (chatId && !/^-?\d{5,20}$/.test(chatId)) return { error: "معرّف محادثة Telegram يجب أن يكون أرقاماً (قد يبدأ بـ -)." };
  const testCode = text(fd, "meta_test_event_code", 30);
  if (testCode && !/^[A-Za-z0-9_-]{3,30}$/.test(testCode)) return { error: "رمز اختبار Meta غير صالح (مثال: TEST12345)." };

  const rows: [string, string, boolean][] = [
    ["store_name", text(fd, "store_name", 80) || "Slim For Him", true],
    ["whatsapp_number", waNorm, true],
    ["contact_phone", text(fd, "contact_phone", 30), true],
    ["contact_email", email, true],
    ["contact_address", text(fd, "contact_address", 200), true],
    ["meta_pixel_id", pixel, true],
    ["meta_purchase_event", purchase, false],
    ["sheets_enabled", fd.get("sheets_enabled") === "on" ? "true" : "false", false],
    ["sheets_spreadsheet_id", sheetIdClean, false],
    ["meta_capi_enabled", fd.get("meta_capi_enabled") === "on" ? "true" : "false", false],
    ["meta_test_event_code", testCode, false],
    ["telegram_enabled", fd.get("telegram_enabled") === "on" ? "true" : "false", false],
    ["telegram_chat_id", chatId, false],
  ];
  const { error } = await admin.supabase.from("store_settings")
    .upsert(rows.map(([key, value, is_public]) => ({ key, value, is_public })), { onConflict: "key" });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: "تم حفظ الإعدادات." };
}

export async function testSheets(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  if (!hasSupabaseServiceEnv()) return { error: "SUPABASE_SECRET_KEY غير مضاف في متغيرات البيئة." };
  if (!sheetsCredentialsConfigured()) return { error: "أضف GOOGLE_SERVICE_ACCOUNT_EMAIL و GOOGLE_PRIVATE_KEY في متغيرات البيئة." };
  const cfg = await getSheetsConfig(createAdminClient());
  if (!cfg.spreadsheetId) return { error: "أدخل معرّف الجدول (Spreadsheet ID) واحفظ الإعدادات أولاً." };
  try {
    await ensureHeader(cfg.spreadsheetId);
    return { ok: "الاتصال ناجح — تم التحقق من الجدول وكتابة صف العناوين عند الحاجة." };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export async function testTelegram(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  if (!telegramTokenConfigured()) return { error: "أضف TELEGRAM_BOT_TOKEN في متغيرات البيئة ثم أعد النشر." };
  const { data } = await admin.supabase.from("store_settings").select("value").eq("key", "telegram_chat_id").maybeSingle();
  const chatId = data?.value || process.env.TELEGRAM_CHAT_ID || "";
  if (!chatId) return { error: "لا يوجد معرّف محادثة. اضغط «اكتشاف تلقائي» بعد إرسال /start للبوت." };
  const r = await sendTelegramMessage(chatId, `✅ <b>اختبار الإشعارات</b>\nتم ربط المتجر بنجاح (${escapeHtml(admin.user.email ?? "admin")}).`);
  return r.ok ? { ok: "أُرسلت رسالة الاختبار — تحقق من Telegram." } : { error: r.error ?? "فشل الإرسال." };
}

export async function detectTelegramChat(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  if (!telegramTokenConfigured()) return { error: "أضف TELEGRAM_BOT_TOKEN في متغيرات البيئة ثم أعد النشر." };
  const r = await detectChatId();
  if (!r.chatId) return { error: r.error ?? "لم نجد رسائل. افتح البوت في Telegram واضغط Start ثم أعد المحاولة." };
  const { error } = await admin.supabase.from("store_settings").upsert({ key: "telegram_chat_id", value: r.chatId, is_public: false }, { onConflict: "key" });
  if (error) return { error: error.message };
  revalidatePath("/admin/settings");
  return { ok: `تم اكتشاف المحادثة${r.name ? ` (${r.name})` : ""} وحفظها: ${r.chatId}` };
}

/** Sends a fake Lead event so it appears in Events Manager → Test events. Requires a test code. */
export async function testMetaEvent(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  if (!hasSupabaseServiceEnv()) return { error: "SUPABASE_SECRET_KEY غير مضاف." };
  const cfg = await getMetaConfig(createAdminClient());
  if (!cfg.pixelId) return { error: "أدخل Pixel ID واحفظ أولاً." };
  const code = cfg.testEventCode;
  if (!code) return { error: "أدخل «رمز اختبار الأحداث» من Events Manager واحفظ أولاً — حتى لا يُحتسب الحدث التجريبي كتحويل حقيقي." };
  const r = await sendMetaEvent({
    eventName: "Lead", eventId: `test-${Date.now()}`, pixelId: cfg.pixelId, testEventCode: code,
    order: { final_total: 1800, quantity: 1, customer_phone: "0550000000", order_number: "TEST" },
  });
  return r.ok ? { ok: "أُرسل حدث تجريبي — يظهر في Events Manager ← Test events." } : { error: r.error ?? "فشل الإرسال." };
}
