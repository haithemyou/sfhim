"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import { ensureHeader, sheetsCredentialsConfigured } from "@/lib/sheets";
import { getSheetsConfig } from "@/lib/order-sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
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
