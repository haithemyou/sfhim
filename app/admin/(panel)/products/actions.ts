"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import { ALL_COLORS, ALL_SIZES } from "@/lib/constants";
import type { ActionState } from "@/components/admin/ActionForm";

const FORBIDDEN: ActionState = { error: "غير مصرّح." };
const MAX_BYTES = 4 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const BUCKET = "product-images";

const refresh = () => { revalidatePath("/"); revalidatePath("/admin/products"); };

export async function updateProduct(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const id = String(fd.get("id") ?? "");
  const name = String(fd.get("name") ?? "").trim();
  const description = String(fd.get("description") ?? "").trim();
  const colors = ALL_COLORS.filter((c) => fd.getAll("colors").includes(c));
  const sizes = ALL_SIZES.filter((s) => fd.getAll("sizes").includes(s));
  if (name.length < 2 || name.length > 200) return { error: "اسم المنتج غير صالح." };
  if (description.length > 2000) return { error: "الوصف طويل جداً (الحد 2000 حرف)." };
  if (colors.length === 0) return { error: "اختر لوناً واحداً على الأقل." };
  if (sizes.length === 0) return { error: "اختر مقاساً واحداً على الأقل." };

  const { error } = await admin.supabase.from("products")
    .update({ name, description, colors, sizes, is_active: fd.get("is_active") === "on" }).eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return { ok: "تم حفظ المنتج." };
}

export async function uploadImages(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const id = String(fd.get("id") ?? "");
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: "اختر صورة واحدة على الأقل." };

  const { data: product } = await admin.supabase.from("products").select("images").eq("id", id).single();
  if (!product) return { error: "المنتج غير موجود." };

  const urls: string[] = [];
  for (const f of files) {
    const ext = TYPES[f.type];
    if (!ext) return { error: `الملف «${f.name}» ليس بصيغة JPG أو PNG أو WebP.` };
    if (f.size > MAX_BYTES) return { error: `الملف «${f.name}» أكبر من 4 ميغابايت.` };
    const path = `${id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await admin.supabase.storage.from(BUCKET).upload(path, f, { contentType: f.type, cacheControl: "31536000" });
    if (error) return { error: "فشل الرفع: " + error.message };
    urls.push(admin.supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
  }
  const { error } = await admin.supabase.from("products").update({ images: [...(product.images as string[]), ...urls] }).eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return { ok: `تم رفع ${urls.length} صورة.` };
}

/** op: remove | up | down | main */
export async function imageOp(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const id = String(fd.get("id") ?? "");
  const index = Number(fd.get("index"));
  const op = String(fd.get("op") ?? "");
  const { data: product } = await admin.supabase.from("products").select("images").eq("id", id).single();
  if (!product) return { error: "المنتج غير موجود." };
  const imgs = [...(product.images as string[])];
  if (!Number.isInteger(index) || index < 0 || index >= imgs.length) return { error: "الصورة غير موجودة." };

  if (op === "remove") {
    const [removed] = imgs.splice(index, 1);
    const marker = `/${BUCKET}/`;
    if (removed.includes(marker)) {
      await admin.supabase.storage.from(BUCKET).remove([decodeURIComponent(removed.split(marker)[1].split("?")[0])]);
    }
  } else if (op === "up" && index > 0) [imgs[index - 1], imgs[index]] = [imgs[index], imgs[index - 1]];
  else if (op === "down" && index < imgs.length - 1) [imgs[index + 1], imgs[index]] = [imgs[index], imgs[index + 1]];
  else if (op === "main") imgs.unshift(...imgs.splice(index, 1));

  const { error } = await admin.supabase.from("products").update({ images: imgs }).eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return { ok: "تم التحديث." };
}
