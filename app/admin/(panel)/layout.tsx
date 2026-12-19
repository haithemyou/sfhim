import type { Metadata } from "next";
import AdminSidebar from "@/components/admin/AdminSidebar";
import { requireAdmin } from "@/lib/auth";
import { signOut } from "../login/actions";

export const metadata: Metadata = { title: "لوحة الإدارة", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, role } = await requireAdmin();
  const { data } = await supabase.from("store_settings").select("value").eq("key", "store_name").maybeSingle();
  const storeName = data?.value || "Slim For Him";

  return (
    <div className="min-h-dvh bg-slate-100 lg:flex">
      <AdminSidebar storeName={storeName} />
      <div className="min-w-0 flex-1">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 text-sm">
          <span className="truncate font-semibold text-slate-600" dir="ltr">{user.email} · {role === "owner" ? "owner" : "admin"}</span>
          <form action={signOut}><button className="btn-ghost !px-4 !py-1.5 text-sm">تسجيل الخروج</button></form>
        </header>
        <main className="p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
