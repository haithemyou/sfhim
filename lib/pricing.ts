import type { DeliveryRow, DeliveryType } from "./types";

/** Delivery price for a wilaya + delivery type, or null when delivery is not available. */
export function deliveryPriceFor(row: DeliveryRow | undefined | null, type: DeliveryType): number | null {
  if (!row || !row.is_active) return null;
  const p = type === "home" ? row.home_price : row.office_price;
  return p === null || p === undefined ? null : p;
}

export function isWilayaAvailable(row: DeliveryRow | undefined | null): boolean {
  return !!row && row.is_active && (row.home_price !== null || row.office_price !== null);
}

/**
 * Display-only totals. The authoritative calculation happens in the database
 * (public.create_order) — the browser never sends a price.
 */
export function computeTotals(offerPrice: number, delivery: number | null) {
  const d = delivery ?? 0;
  return { product: offerPrice, delivery: d, final: offerPrice + d };
}
