import "server-only";
import { createClient } from "@supabase/supabase-js";
import { hasSupabaseServiceEnv, supabaseSecretKey, supabaseUrl } from "./env";

/**
 * Service-role client: BYPASSES Row Level Security. Server-only (the "server-only"
 * import makes the build fail if this file is ever imported into client code).
 * Used only for: creating orders, Google Sheets sync, Meta events, cron.
 */
export function createAdminClient() {
  if (!hasSupabaseServiceEnv()) throw new Error("SUPABASE_SECRET_KEY / Supabase URL are not configured");
  return createClient(supabaseUrl(), supabaseSecretKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
