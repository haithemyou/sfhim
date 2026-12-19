import { COLORS } from "./constants";
import type { OrderSummaryDTO } from "./types";

/** Digits only, international format. Accepts 05…, +213…, 00213…, 213… */
export function normalizeWhatsAppNumber(input: string): string {
  let s = (input ?? "").replace(/[^\d+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("00")) s = s.slice(2);
  if (s.startsWith("0")) s = "213" + s.slice(1);
  return s.replace(/\D/g, "");
}

export function formatItemsText(items: { color: keyof typeof COLORS; size: string }[]): string {
  return items.map((it, i) => `قميص ${i + 1}: ${COLORS[it.color]?.label ?? it.color} / ${it.size}`).join("، ");
}

/** Exact template requested by the owner. The message is pre-filled, never auto-sent. */
export function buildOrderWhatsAppMessage(o: OrderSummaryDTO): string {
  return [
    "السلام عليكم، قمت بطلب منتج من متجركم.",
    "",
    `رقم الطلبية: ${o.order_number}`,
    "",
    `الاسم: ${o.customer_name}`,
    "",
    `العرض: ${o.offer_name}`,
    "",
    `المقاسات والألوان: ${formatItemsText(o.items)}`,
    "",
    `المبلغ الإجمالي: ${o.final_total.toLocaleString("en-US")} دج`,
    "",
    "أريد التواصل معكم بخصوص طلبيتي.",
  ].join("\n");
}

export function whatsappUrl(number: string, message?: string): string {
  const n = normalizeWhatsAppNumber(number);
  return `https://wa.me/${n}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
}
