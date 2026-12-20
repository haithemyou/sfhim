"use server";

import { revalidatePath } from "next/cache";
import { getAdmin } from "@/lib/auth";
import { COLORS } from "@/lib/constants";
import {
  createOrder, deleteOrder, EcotrackError, getCommunes, getLatestStatus, shipWilayaCode, validateOrder,
} from "@/lib/ecotrack";
import { applyOrderStatus } from "@/lib/order-status";
import { getShippingConfig, shippingReady } from "@/lib/shipping-config";
import { DELIVERED_STATUSES } from "@/lib/shipping-status";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import type { ActionState } from "@/components/admin/ActionForm";
import type { OrderRow } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;
const FORBIDDEN: ActionState = { error: "غير مصرّح." };
const msg = (e: unknown) => (e instanceof EcotrackError ? e.message : `خطأ غير متوقع: ${(e as Error).message}`);

async function load(id: string) {
  const admin = await getAdmin();
  if (!admin) return { ok: false as const, fail: FORBIDDEN } as const;
  if (!UUID.test(id)) return { ok: false as const, fail: { error: "بيانات غير صالحة." } } as const;
  const cfg = await getShippingConfig(admin.supabase);
  if (!shippingReady(cfg)) return { ok: false as const, fail: { error: "اربط شركة التوصيل أولاً من صفحة «الشحن»." } } as const;
  const { data } = await admin.supabase.from("orders").select("*, order_items(item_index,color,size)").eq("id", id).maybeSingle();
  if (!data) return { ok: false as const, fail: { error: "الطلبية غير موجودة." } } as const;
  return { ok: true as const, admin, cfg, base: cfg.baseUrl!, order: data as OrderRow } as const;
}

const done = (id: string) => { revalidatePath(`/admin/orders/${id}`); revalidatePath("/admin", "layout"); };

/** Step 1 — create the parcel at the courier (not yet handed over). */
export async function pushShipment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = String(fd.get("id") ?? "");
  const ctx = await load(id);
  if (!ctx.ok) return ctx.fail;
  const { admin, cfg, base, order } = ctx;
  if (order.tracking_number) return { error: "الطلبية مرسلة من قبل." };
  if (order.order_status === "cancelled") return { error: "الطلبية ملغاة." };

  const ship = shipWilayaCode(order.wilaya_code);
  if (!ship) return { error: "لا يمكن تحديد ولاية الشحن لهذه الطلبية." };
  const commune = String(fd.get("commune") ?? "").trim();
  const adresse = String(fd.get("adresse") ?? "").trim().slice(0, 255);
  const stopDesk = fd.get("delivery_type") === "office" ? 1 : 0;
  if (!commune) return { error: "اختر البلدية كما تظهر عند شركة التوصيل." };
  if (!adresse) return { error: "العنوان مطلوب من شركة التوصيل (اكتب البلدية والولاية مثلاً)." };
  const weightRaw = String(fd.get("weight") ?? "").trim();
  const weight = weightRaw ? Number(weightRaw) : undefined;
  if (weight !== undefined && !(weight > 0 && weight < 100)) return { error: "الوزن غير صالح." };

  try {
    // The courier is the source of truth for commune spelling and stop-desk availability.
    const communes = await getCommunes(base, ship);
    const chosen = communes.find((c) => c.nom === commune);
    if (!chosen) return { error: "البلدية غير موجودة في قائمة شركة التوصيل. اخترها من القائمة." };
    if (stopDesk && !chosen.has_stop_desk) return { error: "لا يوجد مكتب استلام في هذه البلدية. اختر «للمنزل» أو بلدية أخرى." };

    const items = [...(order.order_items ?? [])].sort((a, b) => a.item_index - b.item_index)
      .map((i) => `${COLORS[i.color]?.label === "أبيض" ? "Blanc" : "Noir"} ${i.size}`).join(", ");
    const tracking = await createOrder(base, {
      reference: order.order_number,
      nom_client: order.customer_name,
      telephone: order.customer_phone,
      adresse,
      commune: chosen.nom,
      code_wilaya: ship,
      montant: order.final_total, // cash to collect = products + delivery
      stop_desk: stopDesk as 0 | 1,
      code_postal: chosen.code_postal,
      produit: `Slim'N Lift x${order.quantity}: ${items}`,
      remarque: String(fd.get("remarque") ?? "").trim() || order.order_number,
      boutique: cfg.boutique || undefined,
      weight,
    });
    const { error } = await admin.supabase.from("orders").update({
      shipping_provider: "ecotrack", tracking_number: tracking, shipping_state: "created",
      shipping_status: null, shipping_pushed_at: new Date().toISOString(), shipping_error: null,
    }).eq("id", id);
    if (error) return { error: `أُنشئت الطلبية عند الشركة (رقم التتبع ${tracking}) لكن تعذّر حفظه هنا: ${error.message}. دوّن الرقم.` };
    if (order.order_status === "new" || order.order_status === "confirmed") await applyOrderStatus(admin.supabase, id, "processing");
    done(id);
    return { ok: `تم إنشاء الطلبية عند الشركة. رقم التتبع: ${tracking}` };
  } catch (e) {
    await admin.supabase.from("orders").update({ shipping_error: msg(e).slice(0, 500) }).eq("id", id);
    done(id);
    return { error: msg(e) };
  }
}

/** Step 2 — validate: locks the parcel and hands it over for shipping. */
export async function validateShipment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = String(fd.get("id") ?? "");
  const ctx = await load(id);
  if (!ctx.ok) return ctx.fail;
  const { admin, base, order } = ctx;
  if (!order.tracking_number) return { error: "لا يوجد رقم تتبع." };
  try {
    await validateOrder(base, order.tracking_number, fd.get("ask_collection") === "on");
    await admin.supabase.from("orders").update({ shipping_state: "validated", shipping_validated_at: new Date().toISOString(), shipping_error: null }).eq("id", id);
    if (order.order_status !== "delivered" && order.order_status !== "cancelled") await applyOrderStatus(admin.supabase, id, "shipped");
    done(id);
    return { ok: "تمت المصادقة — الطلبية الآن عند شركة التوصيل." };
  } catch (e) {
    return { error: msg(e) };
  }
}

/** Only possible before validation. */
export async function deleteShipment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = String(fd.get("id") ?? "");
  const ctx = await load(id);
  if (!ctx.ok) return ctx.fail;
  const { admin, base, order } = ctx;
  if (!order.tracking_number) return { error: "لا يوجد رقم تتبع." };
  if (order.shipping_state === "validated") return { error: "لا يمكن حذف طلبية تمت مصادقتها. تواصل مع شركة التوصيل." };
  try {
    await deleteOrder(base, order.tracking_number);
    await admin.supabase.from("orders").update({
      shipping_provider: null, tracking_number: null, shipping_state: null, shipping_status: null,
      shipping_pushed_at: null, shipping_checked_at: null, shipping_error: null,
    }).eq("id", id);
    done(id);
    return { ok: "تم حذف الطلبية من عند شركة التوصيل. يمكنك إرسالها من جديد." };
  } catch (e) {
    return { error: msg(e) };
  }
}

async function refreshOne(admin: NonNullable<Awaited<ReturnType<typeof getAdmin>>>, base: string, autoDelivered: boolean, order: OrderRow) {
  const { status } = await getLatestStatus(base, order.tracking_number!);
  await admin.supabase.from("orders").update({ shipping_status: status, shipping_checked_at: new Date().toISOString() }).eq("id", order.id);
  let delivered = false;
  if (autoDelivered && status && DELIVERED_STATUSES.has(status) && order.order_status !== "delivered" && order.order_status !== "cancelled") {
    delivered = (await applyOrderStatus(admin.supabase, order.id, "delivered")).ok;
  }
  return { status, delivered };
}

export async function refreshShipment(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = String(fd.get("id") ?? "");
  const ctx = await load(id);
  if (!ctx.ok) return ctx.fail;
  if (!ctx.order.tracking_number) return { error: "لا يوجد رقم تتبع." };
  try {
    const r = await refreshOne(ctx.admin, ctx.base, ctx.cfg.autoDelivered, ctx.order);
    done(id);
    return { ok: r.delivered ? "تم التسليم — حُدّثت حالة الطلبية إلى «تم التسليم»." : "تم تحديث حالة الشحن." };
  } catch (e) {
    return { error: msg(e) };
  }
}

/** Refreshes up to 40 active shipments (courier rate limit: 50 requests/minute). */
export async function refreshAllShipments(): Promise<ActionState> {
  const admin = await getAdmin();
  if (!admin) return FORBIDDEN;
  const cfg = await getShippingConfig(admin.supabase);
  if (!shippingReady(cfg)) return { error: "اربط شركة التوصيل أولاً." };
  const { data } = await admin.supabase.from("orders").select("*")
    .eq("shipping_state", "validated").not("order_status", "in", "(delivered,cancelled)")
    .order("shipping_checked_at", { ascending: true, nullsFirst: true }).limit(40);
  let delivered = 0, failed = 0;
  const rows = (data ?? []) as OrderRow[];
  for (const o of rows) {
    try { if ((await refreshOne(admin, cfg.baseUrl!, cfg.autoDelivered, o)).delivered) delivered++; } catch { failed++; }
  }
  revalidatePath("/admin", "layout");
  if (rows.length === 0) return { ok: "لا توجد شحنات نشطة للتحديث." };
  return failed ? { error: `حُدّثت ${rows.length - failed} وفشلت ${failed}.` } : { ok: `حُدّثت ${rows.length} شحنة${delivered ? `، منها ${delivered} تم تسليمها` : ""}.` };
}

void hasSupabaseServiceEnv;
