"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import type { ActionState } from "@/components/admin/ActionForm";

function price(v: FormDataEntryValue | null): number | null | typeof NaN {
  const s = String(v ?? "").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : NaN;
}

export async function updateDelivery(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  const code = Number(fd.get("wilaya_code"));
  const home = price(fd.get("home_price"));
  const office = price(fd.get("office_price"));
  const active = fd.get("is_active") === "on";
  if (!Number.isInteger(code) || code < 1) return { error: "ولاية غير صالحة." };
  if (Number.isNaN(home) || Number.isNaN(office)) return { error: "أدخل أرقاماً صحيحة فقط." };
  if (active && home === null && office === null) return { error: "أدخل سعراً واحداً على الأقل قبل التفعيل." };

  const { error } = await admin.supabase.from("delivery_prices")
    .update({ home_price: home, office_price: office, is_active: active }).eq("wilaya_code", code);
  if (error) return { error: error.message };
  revalidatePath("/");
  return { ok: "تم الحفظ." };
}
