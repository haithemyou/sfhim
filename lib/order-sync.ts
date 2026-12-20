import "server-only";
import { createAdminClient } from "./supabase/admin";
import { appendOrder, ensureHeader, sheetsCredentialsConfigured, updateStatusCell } from "./sheets";
import { STATUS_META } from "./constants";
import { sendMetaEvent } from "./meta";
import { formatNewOrderMessage, sendTelegramMessage, telegramTokenConfigured } from "./telegram";
import type { OrderSummaryDTO } from "./types";
import type { OrderRow, OrderStatus } from "./types";

type Admin = ReturnType<typeof createAdminClient>;

async function getSetting(admin: Admin, key: string): Promise<string> {
  const { data } = await admin.from("store_settings").select("value").eq("key", key).maybeSingle();
  return data?.value ?? "";
}

export async function getSheetsConfig(admin: Admin) {
  const enabled = (await getSetting(admin, "sheets_enabled")) !== "false";
  const spreadsheetId = (await getSetting(admin, "sheets_spreadsheet_id")) || process.env.GOOGLE_SHEETS_SPREADSHEET_ID || "";
  return { enabled, spreadsheetId, credentials: sheetsCredentialsConfigured() };
}

export async function getPixelId(admin: Admin): Promise<string> {
  return (await getSetting(admin, "meta_pixel_id")) || process.env.NEXT_PUBLIC_META_PIXEL_ID || "";
}

/** Pixel + Conversions API settings (all editable in /admin/settings). */
export async function getMetaConfig(admin: Admin) {
  return {
    pixelId: await getPixelId(admin),
    capiEnabled: (await getSetting(admin, "meta_capi_enabled")) !== "false",
    testEventCode: await getSetting(admin, "meta_test_event_code"),
  };
}

/** Telegram alert for a freshly saved order. Never throws; the order is already safe. */
export async function notifyNewOrder(order: OrderSummaryDTO, origin: string) {
  try {
    const admin = createAdminClient();
    if ((await getSetting(admin, "telegram_enabled")) !== "true" || !telegramTokenConfigured()) return;
    const chatId = (await getSetting(admin, "telegram_chat_id")) || process.env.TELEGRAM_CHAT_ID || "";
    if (!chatId) return;
    const base = process.env.NEXT_PUBLIC_SITE_URL || origin;
    const r = await sendTelegramMessage(chatId, formatNewOrderMessage(order, `${base}/admin/orders/${order.id}`));
    if (r.ok) await admin.from("orders").update({ telegram_notified_at: new Date().toISOString() }).eq("id", order.id);
    else console.error("[telegram] send failed:", r.error);
  } catch (e) {
    console.error("[telegram] notify failed", (e as Error).message);
  }
}

/**
 * Sends one order to Google Sheets and records the outcome in `orders.sheet_sync_*`.
 * The order itself is already safe in Supabase; a failure here never loses it —
 * it stays `failed` and is retried by the cron job or the admin "retry" button.
 */
export async function syncOrderToSheets(orderId: string): Promise<{ ok: boolean; error?: string }> {
  const admin = createAdminClient();
  const { data: order, error } = await admin.from("orders").select("*, order_items(*)").eq("id", orderId).single();
  if (error || !order) return { ok: false, error: error?.message ?? "order not found" };
  const o = order as OrderRow;
  if (o.sheet_sync_status === "synced") return { ok: true };

  const cfg = await getSheetsConfig(admin);
  if (!cfg.enabled || !cfg.credentials || !cfg.spreadsheetId) {
    const why = !cfg.enabled ? "المزامنة معطّلة في الإعدادات"
      : !cfg.credentials ? "بيانات حساب Google غير مضافة في متغيرات البيئة"
      : "معرّف الجدول (Spreadsheet ID) غير محدد";
    await admin.from("orders").update({ sheet_sync_status: "disabled", sheet_sync_error: why }).eq("id", orderId);
    return { ok: false, error: why };
  }

  try {
    await ensureHeader(cfg.spreadsheetId);
    await appendOrder(cfg.spreadsheetId, o);
    await admin.from("orders").update({
      sheet_sync_status: "synced", sheet_synced_at: new Date().toISOString(),
      sheet_sync_attempts: o.sheet_sync_attempts + 1, sheet_sync_error: null,
    }).eq("id", orderId);
    return { ok: true };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500);
    await admin.from("orders").update({
      sheet_sync_status: "failed", sheet_sync_attempts: o.sheet_sync_attempts + 1, sheet_sync_error: msg,
    }).eq("id", orderId);
    console.error("[sheets] sync failed for", o.order_number, msg);
    return { ok: false, error: msg };
  }
}

/** Retries orders that are not synced yet. `includeDisabled` is used by the admin button. */
export async function syncPendingOrders(opts: { limit?: number; includeDisabled?: boolean } = {}) {
  const admin = createAdminClient();
  const statuses = opts.includeDisabled ? ["pending", "failed", "disabled"] : ["pending", "failed"];
  const { data } = await admin.from("orders").select("id")
    .in("sheet_sync_status", statuses).lt("sheet_sync_attempts", 20)
    .order("created_at").limit(opts.limit ?? 25);
  let synced = 0, failed = 0;
  for (const row of data ?? []) {
    const r = await syncOrderToSheets(row.id);
    if (r.ok) synced++; else failed++;
  }
  return { processed: (data ?? []).length, synced, failed };
}

/** Best effort: mirror a status change into the spreadsheet row. */
export async function pushStatusToSheet(order: Pick<OrderRow, "order_number" | "sheet_sync_status">, status: OrderStatus) {
  if (order.sheet_sync_status !== "synced") return;
  try {
    const admin = createAdminClient();
    const cfg = await getSheetsConfig(admin);
    if (!cfg.enabled || !cfg.credentials || !cfg.spreadsheetId) return;
    await updateStatusCell(cfg.spreadsheetId, order.order_number, STATUS_META[status].label);
  } catch (e) {
    console.error("[sheets] status update failed", (e as Error).message);
  }
}

/**
 * Purchase is a *business-confirmed* event: it is sent from the server only when the
 * admin moves an order to the status chosen in settings (default: delivered), and at
 * most once per order.
 */
export async function maybeSendPurchase(order: OrderRow, newStatus: OrderStatus) {
  try {
    const admin = createAdminClient();
    const trigger = (await getSetting(admin, "meta_purchase_event")) || "delivered";
    if (newStatus !== trigger || order.meta_purchase_sent_at) return;
    const meta = await getMetaConfig(admin);
    if (!meta.capiEnabled) return;
    const r = await sendMetaEvent({ eventName: "Purchase", eventId: `purchase-${order.id}`, pixelId: meta.pixelId, order, testEventCode: meta.testEventCode });
    if (r.ok) await admin.from("orders").update({ meta_purchase_sent_at: new Date().toISOString() }).eq("id", order.id);
  } catch (e) {
    console.error("[meta] purchase failed", (e as Error).message);
  }
}
