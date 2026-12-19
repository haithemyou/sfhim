import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { hasSupabasePublicEnv } from "./supabase/env";

export interface AdminContext {
  supabase: Awaited<ReturnType<typeof createClient>>;
  user: { id: string; email?: string };
  role: "owner" | "admin";
}

/** Page / layout guard. Redirects to the login page unless the user is a registered admin. */
export async function requireAdmin(): Promise<AdminContext> {
  const ctx = await getAdmin();
  if (!ctx) redirect("/admin/login");
  return ctx;
}

/** Non-redirecting variant used by server actions and route handlers. */
export async function getAdmin(): Promise<AdminContext | null> {
  if (!hasSupabasePublicEnv()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("admin_profiles").select("role").eq("user_id", user.id).maybeSingle();
  if (!profile) return null;
  return { supabase, user: { id: user.id, email: user.email }, role: profile.role };
}
