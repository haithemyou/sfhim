"use client";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

const fired = new Set<string>();

/**
 * Browser-side Meta Pixel event.
 * - `once` makes the call idempotent for the page's lifetime (no duplicate events).
 * - `eventID` is shared with the server (Conversions API) so Meta de-duplicates.
 * Purchase is deliberately NOT fired from the browser: it is sent by the server only when
 * the business confirms the sale (see lib/order-sync.ts → maybeSendPurchase).
 */
export function trackPixel(
  event: "ViewContent" | "AddToCart" | "InitiateCheckout" | "Lead",
  params: Record<string, unknown> = {},
  opts: { once?: string; eventID?: string } = {},
) {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  if (opts.once) {
    if (fired.has(opts.once)) return;
    fired.add(opts.once);
  }
  if (opts.eventID) window.fbq("track", event, params, { eventID: opts.eventID });
  else window.fbq("track", event, params);
}
