import "server-only";
import { hasSupabaseServiceEnv } from "./supabase/env";
import { maybeSendPurchase, pushStatusToSheet } from "./order-sync";
import type { AdminContext } from "./auth";
import type { OrderRow, OrderStatus } from "./types";

/**
 * Single place that changes an order's status. Runs as the signed-in admin (so Row Level
 * Security applies), then mirrors the change to Google Sheets and — once, on the
 * business-confirmed status — sends the Meta Purchase event.
 */
export async function applyOrderStatus(supabase: AdminContext["supabase"], id: string, status: OrderStatus) {
  const { data, error } = await supabase.from("orders").update({ order_status: status }).eq("id", id)
    .select("*, order_items(item_index,color,size)").single();
  if (error || !data) return { ok: false as const, error: error?.message ?? "not found" };
  if (hasSupabaseServiceEnv()) {
    await pushStatusToSheet(data as OrderRow, status);
    await maybeSendPurchase(data as OrderRow, status);
  }
  return { ok: true as const, order: data as OrderRow };
}
