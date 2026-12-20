export type OrderStatus = "new" | "confirmed" | "processing" | "shipped" | "delivered" | "cancelled";
export type DeliveryType = "home" | "office";
export type ColorId = "white" | "black";
export type SizeId = "S" | "M" | "L" | "XL" | "XXL" | "XXXL";

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  images: string[];
  colors: ColorId[];
  sizes: SizeId[];
  is_active: boolean;
}

export interface Offer {
  id: number;
  name: string;
  quantity: number;
  price: number;
  reference_price: number | null;
  savings: number | null;
  savings_label: string | null;
  badge_text: string | null;
  is_featured: boolean;
  sort_order: number;
  is_active: boolean;
}

export interface DeliveryRow {
  wilaya_code: number;
  wilaya_name: string;
  home_price: number | null;
  office_price: number | null;
  is_active: boolean;
}

export interface PublicSettings {
  store_name: string;
  whatsapp_number: string;
  contact_phone: string;
  contact_email: string;
  contact_address: string;
  meta_pixel_id: string;
}

export interface OrderItem {
  item_index: number;
  color: ColorId;
  size: SizeId;
  product_name?: string;
}

export interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  wilaya_code: number;
  wilaya_name: string;
  municipality_name: string;
  delivery_type: DeliveryType;
  offer_id: number | null;
  offer_name: string;
  quantity: number;
  product_total: number;
  delivery_price: number;
  final_total: number;
  order_status: OrderStatus;
  notes: string | null;
  sheet_sync_status: "pending" | "synced" | "failed" | "disabled";
  sheet_sync_attempts: number;
  sheet_sync_error: string | null;
  sheet_synced_at: string | null;
  meta_lead_sent_at: string | null;
  meta_purchase_sent_at: string | null;
  shipping_provider: string | null;
  tracking_number: string | null;
  shipping_state: "created" | "validated" | null;
  shipping_status: string | null;
  shipping_pushed_at: string | null;
  shipping_validated_at: string | null;
  shipping_checked_at: string | null;
  shipping_error: string | null;
  telegram_notified_at: string | null;
  created_at: string;
  updated_at: string;
  order_items?: OrderItem[];
}

/** What the customer's browser receives after a successful order. */
export interface OrderSummaryDTO {
  id: string;
  order_number: string;
  duplicate: boolean;
  customer_name: string;
  customer_phone: string;
  wilaya_name: string;
  municipality_name: string;
  delivery_type: DeliveryType;
  offer_name: string;
  quantity: number;
  product_total: number;
  delivery_price: number;
  final_total: number;
  items: { color: ColorId; size: SizeId }[];
}

export interface StorefrontData {
  product: Product | null;
  offers: Offer[];
  delivery: DeliveryRow[];
  settings: PublicSettings;
  /** "database" when read from Supabase, "defaults" when Supabase is not configured (local preview). */
  source: "database" | "defaults";
}
