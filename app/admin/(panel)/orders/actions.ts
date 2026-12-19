"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import { STATUS_ORDER } from "@/lib/constants";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import { maybeSendPurchase, pushStatusToSheet, syncOrderToSheets, syncPendingOrders } from "@/lib/order-sync";
import type { ActionState } from "@/components/admin/ActionForm";
import type { OrderRow, OrderStatus } from "@/lib/types";

const FORBIDDEN: ActionState = { error: "غير مصرّح." };
const UUID = /^[0-9a-f-]{36}$/i;

export async function setOrderStatus(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as OrderStatus;
  if (!UUID.test(id) || !STATUS_ORDER.includes(status)) return { error: "بيانات غير صالحة." };

  // Runs as the signed-in admin, so Row Level Security enforces the permission.
  const { data, error } = await admin.supabase.from("orders").update({ order_status: status }).eq("id", id)
    .select("*, order_items(item_index,color,size)").single();
  if (error || !data) return { error: "تعذّر تحديث الحالة: " + (error?.message ?? "") };

  if (hasSupabaseServiceEnv()) {
    await pushStatusToSheet(data as OrderRow, status); // keep the spreadsheet in step (best effort)
    await maybeSendPurchase(data as OrderRow, status); // Purchase only on the business-confirmed status, once
  }
  revalidatePath("/admin", "layout");
  return { ok: "تم تحديث الحالة." };
}

export async function saveNotes(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const id = String(formData.get("id") ?? "");
  const notes = String(formData.get("notes") ?? "").slice(0, 4000);
  if (!UUID.test(id)) return { error: "بيانات غير صالحة." };
  const { error } = await admin.supabase.from("orders").update({ notes: notes || null }).eq("id", id);
  if (error) return { error: "تعذّر الحفظ: " + error.message };
  revalidatePath(`/admin/orders/${id}`);
  return { ok: "تم حفظ الملاحظات." };
}

export async function retryOrderSync(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return { error: "بيانات غير صالحة." };
  if (!hasSupabaseServiceEnv()) return { error: "SUPABASE_SECRET_KEY غير مضاف." };
  const r = await syncOrderToSheets(id);
  revalidatePath(`/admin/orders/${id}`);
  revalidatePath("/admin");
  return r.ok ? { ok: "تمت المزامنة مع Google Sheets." } : { error: r.error ?? "فشلت المزامنة" };
}

export async function retryAllSync(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  if (!hasSupabaseServiceEnv()) return { error: "SUPABASE_SECRET_KEY غير مضاف." };
  const r = await syncPendingOrders({ limit: 50, includeDisabled: true });
  revalidatePath("/admin", "layout");
  if (r.processed === 0) return { ok: "لا توجد طلبات تحتاج إلى مزامنة." };
  return r.failed === 0 ? { ok: `تمت مزامنة ${r.synced} طلب.` } : { error: `تمت مزامنة ${r.synced}، وفشلت ${r.failed}. راجع الإعدادات.` };
}
