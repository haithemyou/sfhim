import { createClient } from "@supabase/supabase-js";
import { hasSupabasePublicEnv, supabasePublishableKey, supabaseUrl } from "./env";

/** Anonymous client for public storefront reads (RLS allows only public data). */
export function createPublicClient() {
  if (!hasSupabasePublicEnv()) return null;
  return createClient(supabaseUrl(), supabasePublishableKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
