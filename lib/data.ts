import { createPublicClient } from "./supabase/public";
import { defaultDelivery, defaultOffers, defaultProduct, defaultSettings } from "@/data/catalog-defaults";
import type { DeliveryRow, Offer, Product, PublicSettings, StorefrontData } from "./types";

const SETTINGS_KEYS = ["store_name", "whatsapp_number", "contact_phone", "contact_email", "contact_address", "meta_pixel_id"] as const;

export function mergeSettings(rows: { key: string; value: string }[] | null): PublicSettings {
  const map = Object.fromEntries((rows ?? []).map((r) => [r.key, r.value]));
  const s = { ...defaultSettings } as Record<string, string>;
  for (const k of SETTINGS_KEYS) if (map[k] !== undefined && map[k] !== "") s[k] = map[k];
  // Environment fallbacks (so the owner can configure either in /admin/settings or in Vercel).
  if (!s.whatsapp_number) s.whatsapp_number = process.env.STORE_WHATSAPP_NUMBER ?? "";
  if (!s.meta_pixel_id) s.meta_pixel_id = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? "";
  return s as unknown as PublicSettings;
}

/** Everything the public landing page needs, read with the anonymous key (RLS-protected). */
export async function getStorefrontData(): Promise<StorefrontData> {
  const client = createPublicClient();
  if (!client) {
    return {
      product: defaultProduct, offers: defaultOffers, delivery: defaultDelivery,
      settings: mergeSettings(null), source: "defaults",
    };
  }
  const [p, o, d, s] = await Promise.all([
    client.from("products").select("*").eq("is_active", true).order("created_at").limit(1).maybeSingle(),
    client.from("offers").select("*").eq("is_active", true).order("sort_order"),
    client.from("delivery_prices").select("wilaya_code,wilaya_name,home_price,office_price,is_active").order("wilaya_code"),
    client.from("store_settings").select("key,value"),
  ]);
  const err = p.error ?? o.error ?? d.error ?? s.error;
  if (err) {
    // E.g. first deploy before the SQL migrations were applied. Don't fail the build/page:
    // show the built-in defaults (with the "preview" notice) and retry on the next revalidation.
    console.error(`[storefront] could not load data from Supabase: ${err.message}`);
    return { product: defaultProduct, offers: defaultOffers, delivery: defaultDelivery, settings: mergeSettings(null), source: "defaults" };
  }

  const product = (p.data as Product | null) ?? null;
  const offers = (o.data as Offer[]) ?? [];
  return {
    product,
    offers,
    delivery: (d.data as DeliveryRow[]) ?? [],
    settings: mergeSettings(s.data as { key: string; value: string }[]),
    source: "database",
  };
}
