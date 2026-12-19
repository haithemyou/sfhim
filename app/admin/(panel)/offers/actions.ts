"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import type { ActionState } from "@/components/admin/ActionForm";

const intOrNull = (v: FormDataEntryValue | null) => {
  const s = String(v ?? "").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : NaN;
};

export async function updateOffer(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return { error: "غير مصرّح." };
  const id = Number(fd.get("id"));
  const name = String(fd.get("name") ?? "").trim();
  const quantity = intOrNull(fd.get("quantity"));
  const price = intOrNull(fd.get("price"));
  const reference = intOrNull(fd.get("reference_price"));
  const savings = intOrNull(fd.get("savings"));
  const sort = intOrNull(fd.get("sort_order")) ?? 0;

  if (!Number.isInteger(id)) return { error: "عرض غير صالح." };
  if (name.length < 1 || name.length > 80) return { error: "اسم العرض مطلوب." };
  if (quantity === null || Number.isNaN(quantity) || quantity < 1 || quantity > 3) return { error: "الكمية يجب أن تكون بين 1 و 3." };
  if (price === null || Number.isNaN(price)) return { error: "السعر غير صالح." };
  if (Number.isNaN(reference) || Number.isNaN(savings) || Number.isNaN(sort)) return { error: "تحقق من الأرقام المدخلة." };

  const { error } = await admin.supabase.from("offers").update({
    name, quantity, price, reference_price: reference, savings,
    savings_label: String(fd.get("savings_label") ?? "").trim() || null,
    badge_text: String(fd.get("badge_text") ?? "").trim() || null,
    is_featured: fd.get("is_featured") === "on",
    is_active: fd.get("is_active") === "on",
    sort_order: sort,
  }).eq("id", id);
  if (error) return { error: error.message };
  revalidatePath("/");
  revalidatePath("/admin/offers");
  return { ok: "تم حفظ العرض." };
}
