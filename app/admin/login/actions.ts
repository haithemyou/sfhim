"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { hasSupabasePublicEnv } from "@/lib/supabase/env";
import type { ActionState } from "@/components/admin/ActionForm";

export async function signIn(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!hasSupabasePublicEnv()) return { error: "لم يتم ضبط متغيرات Supabase بعد." };
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: "أدخل البريد الإلكتروني وكلمة المرور." };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "البريد الإلكتروني أو كلمة المرور غير صحيحة." };

  const { data: profile } = await supabase.from("admin_profiles").select("role").eq("user_id", data.user.id).maybeSingle();
  if (!profile) {
    await supabase.auth.signOut();
    return { error: "هذا الحساب ليس لديه صلاحية الدخول إلى لوحة الإدارة." };
  }
  redirect("/admin");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/admin/login");
}
