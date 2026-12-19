// Used ONLY when Supabase environment variables are missing (local UI preview).
// It mirrors supabase/migrations/*_seed_*.sql. Orders cannot be placed in this mode.
import deliverySeed from "./delivery-seed.json";
import wilayas from "./wilayas.json";
import type { DeliveryRow, Offer, Product, PublicSettings } from "@/lib/types";

export const defaultProduct: Product = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "slim-n-lift",
  name: "قميص التنحيف للرجال Slim'N Lift",
  description:
    "قميص تنحيف للرجال بتصميم مشدود يمنحك مظهراً أنحف وقواماً أكثر شداً عند ارتدائه. متوفر باللونين الأبيض والأسود.",
  images: ["/product/shirt-main.jpg", "/product/box-crop.jpg"],
  colors: ["white", "black"],
  sizes: ["S", "M", "L", "XL", "XXL"],
  is_active: true,
};

export const defaultOffers: Offer[] = [
  { id: 1, name: "قميص واحد", quantity: 1, price: 1800, reference_price: null, savings: null, savings_label: null, badge_text: null, is_featured: false, sort_order: 1, is_active: true },
  { id: 2, name: "قميصان", quantity: 2, price: 2400, reference_price: null, savings: null, savings_label: null, badge_text: null, is_featured: false, sort_order: 2, is_active: true },
  { id: 3, name: "3 قمصان", quantity: 3, price: 3200, reference_price: 3900, savings: 700, savings_label: "وفّر 700 دج", badge_text: "العرض الأكثر طلباً", is_featured: true, sort_order: 3, is_active: true },
];

const prices = deliverySeed as Record<string, (number | null)[]>;
export const defaultDelivery: DeliveryRow[] = (wilayas as { code: number; name_ar: string }[]).map((w) => {
  const p = prices[String(w.code)];
  const home = p ? p[0] : null;
  const office = p ? p[1] : null;
  return { wilaya_code: w.code, wilaya_name: w.name_ar, home_price: home, office_price: office, is_active: !!p && (home !== null || office !== null) };
});

export const defaultSettings: PublicSettings = {
  store_name: "Slim For Him",
  whatsapp_number: "",
  contact_phone: "",
  contact_email: "",
  contact_address: "",
  meta_pixel_id: "",
};
