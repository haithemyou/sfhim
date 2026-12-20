"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import { EcotrackError, normalizeBaseUrl, validateToken } from "@/lib/ecotrack";
import { getShippingConfig } from "@/lib/shipping-config";
import type { ActionState } from "@/components/admin/ActionForm";

export async function saveShippingSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  const raw = String(fd.get("ecotrack_base_url") ?? "").trim();
  let base = "";
  if (raw) {
    try { base = normalizeBaseUrl(raw); } catch (e) { return { error: (e as Error).message }; }
  }
  const enabled = fd.get("ecotrack_enabled") === "on";
  if (enabled && !base) return { error: "أدخل رابط شركة التوصيل قبل التفعيل." };
  const rows = [
    ["ecotrack_enabled", enabled ? "true" : "false"],
    ["ecotrack_base_url", base],
    ["ecotrack_boutique", String(fd.get("ecotrack_boutique") ?? "").trim().slice(0, 80)],
    ["ecotrack_auto_delivered", fd.get("ecotrack_auto_delivered") === "on" ? "true" : "false"],
  ].map(([key, value]) => ({ key, value, is_public: false }));
  const { error } = await admin.supabase.from("store_settings").upsert(rows, { onConflict: "key" });
  if (error) return { error: error.message };
  revalidatePath("/admin", "layout");
  return { ok: "تم حفظ إعدادات الشحن." };
}

export async function testEcotrack(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  const cfg = await getShippingConfig(admin.supabase);
  if (!cfg.tokenConfigured) return { error: "أضف ECOTRACK_API_TOKEN في متغيرات البيئة (Vercel) ثم أعد النشر." };
  if (!cfg.baseUrl) return { error: "أدخل رابط شركة التوصيل الصحيح واحفظ أولاً." };
  try {
    const ok = await validateToken(cfg.baseUrl);
    return ok ? { ok: "الاتصال ناجح — التوكن صالح." } : { error: "التوكن غير صالح." };
  } catch (e) {
    return { error: e instanceof EcotrackError ? e.message : (e as Error).message };
  }
}
