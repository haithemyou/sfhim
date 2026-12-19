import { z } from "zod";
import { ALL_COLORS, ALL_SIZES } from "./constants";

const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

/** Converts Arabic-Indic digits, strips separators and converts +213 / 00213 to a leading 0. */
export function normalizePhone(input: string): string {
  let s = (input ?? "")
    .replace(ARABIC_DIGITS, (d) => String((d.charCodeAt(0) & 0xf) % 10))
    .replace(/[\s\-.()]/g, "");
  if (s.startsWith("+213")) s = "0" + s.slice(4);
  else if (s.startsWith("00213")) s = "0" + s.slice(5);
  else if (/^213\d{9}$/.test(s)) s = "0" + s.slice(3);
  if (/^[567]\d{8}$/.test(s)) s = "0" + s; // typed without the leading zero
  return s;
}

/** Algerian mobile numbers: 05xx / 06xx / 07xx followed by 8 digits. */
export const PHONE_RE = /^0[567]\d{8}$/;
export const isValidPhone = (p: string) => PHONE_RE.test(normalizePhone(p));

const NAME_RE = /^[\p{L}\p{M}\s'’.\-]+$/u;
export const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();
export const isValidName = (s: string) => {
  const n = cleanName(s);
  return n.length >= 2 && n.length <= 80 && NAME_RE.test(n);
};

export const MSG = {
  name: "يرجى إدخال الاسم الكامل (حروف فقط، حرفان على الأقل)",
  phone: "رقم الهاتف غير صحيح — يجب أن يبدأ بـ 05 أو 06 أو 07 ويتكون من 10 أرقام",
  wilaya: "يرجى اختيار الولاية",
  wilayaUnavailable: "عذراً، التوصيل غير متوفر حالياً لهذه الولاية",
  municipality: "يرجى اختيار البلدية",
  deliveryType: "يرجى اختيار طريقة التوصيل",
  deliveryTypeUnavailable: "طريقة التوصيل هذه غير متوفرة في ولايتك، اختر الطريقة الأخرى",
  size: (i: number) => `يرجى اختيار مقاس القميص ${i}`,
  color: (i: number) => `يرجى اختيار لون القميص ${i}`,
} as const;

/** Server-side schema for POST /api/orders. Note: there is intentionally no price field. */
export const orderSchema = z.object({
  clientToken: z.uuid(),
  name: z.string().refine(isValidName, MSG.name).transform(cleanName),
  phone: z.string().transform(normalizePhone).refine((p) => PHONE_RE.test(p), MSG.phone),
  wilayaCode: z.number().int().min(1).max(99),
  municipality: z.string().trim().min(1, MSG.municipality).max(120),
  deliveryType: z.enum(["home", "office"]),
  offerId: z.number().int().positive(),
  items: z
    .array(z.object({ color: z.enum(ALL_COLORS as [string, ...string[]]), size: z.enum(ALL_SIZES as [string, ...string[]]) }))
    .min(1)
    .max(3),
  website: z.string().max(0, "طلب غير صالح").optional(), // honeypot — real users never fill it
});
export type OrderPayload = z.infer<typeof orderSchema>;
