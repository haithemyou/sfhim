import "server-only";
import type { AdminContext } from "./auth";
import { ecotrackTokenConfigured, normalizeBaseUrl } from "./ecotrack";

export interface ShippingConfig {
  enabled: boolean;
  baseUrlRaw: string;
  /** Validated https://*.ecotrack.dz URL, or null when missing/invalid. */
  baseUrl: string | null;
  boutique: string;
  autoDelivered: boolean;
  tokenConfigured: boolean;
}

export async function getShippingConfig(supabase: AdminContext["supabase"]): Promise<ShippingConfig> {
  const { data } = await supabase.from("store_settings").select("key,value")
    .in("key", ["ecotrack_enabled", "ecotrack_base_url", "ecotrack_boutique", "ecotrack_auto_delivered"]);
  const v = Object.fromEntries((data ?? []).map((r) => [r.key, r.value])) as Record<string, string>;
  let baseUrl: string | null = null;
  try { baseUrl = v.ecotrack_base_url ? normalizeBaseUrl(v.ecotrack_base_url) : null; } catch { baseUrl = null; }
  return {
    enabled: v.ecotrack_enabled === "true",
    baseUrlRaw: v.ecotrack_base_url ?? "",
    baseUrl,
    boutique: v.ecotrack_boutique ?? "",
    autoDelivered: v.ecotrack_auto_delivered !== "false",
    tokenConfigured: ecotrackTokenConfigured(),
  };
}

export const shippingReady = (c: ShippingConfig) => c.enabled && c.tokenConfigured && !!c.baseUrl;
