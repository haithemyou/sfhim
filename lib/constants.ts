import type { ColorId, OrderStatus, SizeId } from "./types";

export const COLORS: Record<ColorId, { label: string; hex: string }> = {
  white: { label: "أبيض", hex: "#ffffff" },
  black: { label: "أسود", hex: "#111827" },
};
export const ALL_COLORS: ColorId[] = ["white", "black"];
export const ALL_SIZES: SizeId[] = ["S", "M", "L", "XL", "XXL", "XXXL"];

/** Weight guide taken from the owner's size chart image (only sizes present in it). */
export const SIZE_GUIDE: Partial<Record<SizeId, string>> = {
  M: "من 65 إلى 77 كغ",
  L: "من 80 إلى 95 كغ",
  XL: "من 100 إلى 115 كغ",
  XXL: "من 120 إلى 135 كغ",
  XXXL: "أكثر من 135 كغ",
};

export const STATUS_ORDER: OrderStatus[] = ["new", "confirmed", "processing", "shipped", "delivered", "cancelled"];
export const STATUS_META: Record<OrderStatus, { label: string; badge: string; bar: string }> = {
  new: { label: "جديد", badge: "bg-blue-100 text-blue-800", bar: "#2563eb" },
  confirmed: { label: "مؤكد", badge: "bg-indigo-100 text-indigo-800", bar: "#4f46e5" },
  processing: { label: "قيد التجهيز", badge: "bg-amber-100 text-amber-800", bar: "#d97706" },
  shipped: { label: "تم الشحن", badge: "bg-cyan-100 text-cyan-800", bar: "#0891b2" },
  delivered: { label: "تم التسليم", badge: "bg-green-100 text-green-800", bar: "#16a34a" },
  cancelled: { label: "ملغي", badge: "bg-red-100 text-red-800", bar: "#dc2626" },
};

export const DELIVERY_TYPE_LABEL = { home: "التوصيل للمنزل", office: "التوصيل للمكتب" } as const;

export const SYNC_META = {
  pending: { label: "بانتظار المزامنة", badge: "bg-amber-100 text-amber-800" },
  synced: { label: "تمت المزامنة", badge: "bg-green-100 text-green-800" },
  failed: { label: "فشلت المزامنة", badge: "bg-red-100 text-red-800" },
  disabled: { label: "غير مفعّلة", badge: "bg-slate-100 text-slate-700" },
} as const;

export const SITE_TIMEZONE = "Africa/Algiers";
