import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { STATUS_META, STATUS_ORDER } from "@/lib/constants";
import { formatDZD } from "@/lib/format";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import type { OrderRow, OrderStatus } from "@/lib/types";
import { BarChart, ErrorBox, PageTitle, StatCard, StatusBadge, SyncBadge } from "@/components/admin/ui";
import ActionForm from "@/components/admin/ActionForm";
import { retryAllSync } from "./orders/actions";

interface Stats {
  total_orders: number;
  by_status: Partial<Record<OrderStatus, number>>;
  total_sales: number;
  delivered_sales: number;
  daily: { day: string; orders: number; sales: number }[];
  top_wilayas: { wilaya_name: string; orders: number }[];
  sheet_sync: Partial<Record<"pending" | "synced" | "failed" | "disabled", number>>;
}

export default async function Overview() {
  const { supabase } = await requireAdmin();
  const [{ data: stats, error }, { data: recent }, { count: readyToShip }] = await Promise.all([
    supabase.rpc("admin_stats"),
    supabase.from("orders").select("*, order_items(item_index,color,size)").order("created_at", { ascending: false }).limit(10),
    supabase.from("orders").select("id", { count: "exact", head: true }).in("order_status", ["confirmed", "processing"]).is("tracking_number", null),
  ]);

  if (error || !stats) {
    return (
      <>
        <PageTitle title="نظرة عامة" />
        <ErrorBox>تعذّر تحميل الإحصائيات: {error?.message}. تأكد من تطبيق جميع ملفات الهجرة (migrations) في Supabase.</ErrorBox>
      </>
    );
  }
  const s = stats as Stats;
  const notSynced = (s.sheet_sync.pending ?? 0) + (s.sheet_sync.failed ?? 0) + (s.sheet_sync.disabled ?? 0);

  return (
    <>
      <PageTitle title="نظرة عامة" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <StatCard label="إجمالي الطلبات" value={s.total_orders} />
        {STATUS_ORDER.map((st) => (
          <StatCard key={st} label={`طلبات ${STATUS_META[st].label}`} value={s.by_status[st] ?? 0} />
        ))}
        <StatCard label="جاهزة للإرسال لشركة التوصيل" value={readyToShip ?? 0} />
        <StatCard tone="money" label="إجمالي المبيعات (بدون الملغاة)" value={formatDZD(s.total_sales)} />
        <StatCard tone="money" label="مبيعات تم تسليمها" value={formatDZD(s.delivered_sales)} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section className="card p-5 lg:col-span-2">
          <h2 className="mb-3 text-lg font-extrabold">الطلبات خلال آخر 14 يوماً</h2>
          <BarChart data={s.daily.map((d) => ({ label: d.day.slice(8), value: d.orders }))} />
        </section>
        <section className="card space-y-5 p-5">
          <div>
            <h2 className="mb-2 text-lg font-extrabold">أكثر الولايات طلباً</h2>
            {s.top_wilayas.length === 0 ? <p className="text-sm text-slate-500">لا توجد بيانات بعد.</p> : (
              <ol className="space-y-1.5">
                {s.top_wilayas.map((w) => (
                  <li key={w.wilaya_name} className="flex justify-between text-sm"><span>{w.wilaya_name}</span><b>{w.orders}</b></li>
                ))}
              </ol>
            )}
          </div>
          <div className="border-t border-slate-100 pt-4">
            <h2 className="mb-2 text-lg font-extrabold">مزامنة Google Sheets</h2>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="flex items-center gap-1"><SyncBadge status="synced" /> {s.sheet_sync.synced ?? 0}</span>
              <span className="flex items-center gap-1"><SyncBadge status="failed" /> {s.sheet_sync.failed ?? 0}</span>
              <span className="flex items-center gap-1"><SyncBadge status="pending" /> {s.sheet_sync.pending ?? 0}</span>
              <span className="flex items-center gap-1"><SyncBadge status="disabled" /> {s.sheet_sync.disabled ?? 0}</span>
            </div>
            {notSynced > 0 && hasSupabaseServiceEnv() && (
              <ActionForm action={retryAllSync} submitLabel="إعادة مزامنة غير المتزامن" className="mt-3" submitClassName="btn-ghost !py-2 text-sm" />
            )}
          </div>
        </section>
      </div>

      <section className="card mt-6 overflow-hidden">
        <div className="flex items-center justify-between p-5 pb-3">
          <h2 className="text-lg font-extrabold">آخر الطلبات</h2>
          <Link href="/admin/orders" className="text-sm font-bold text-royal-700 underline">كل الطلبات</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-right text-sm">
            <thead className="bg-slate-50 text-slate-500"><tr>
              <th className="px-4 py-2">رقم الطلب</th><th className="px-4 py-2">العميل</th><th className="px-4 py-2">الولاية</th>
              <th className="px-4 py-2">المجموع</th><th className="px-4 py-2">الحالة</th>
            </tr></thead>
            <tbody>
              {((recent ?? []) as OrderRow[]).map((o) => (
                <tr key={o.id} className="border-t border-slate-100">
                  <td className="px-4 py-2.5"><Link className="font-bold text-royal-700 underline" href={`/admin/orders/${o.id}`} dir="ltr">{o.order_number}</Link></td>
                  <td className="px-4 py-2.5">{o.customer_name}</td>
                  <td className="px-4 py-2.5">{o.wilaya_name}</td>
                  <td className="px-4 py-2.5 font-bold">{formatDZD(o.final_total)}</td>
                  <td className="px-4 py-2.5"><StatusBadge status={o.order_status} /></td>
                </tr>
              ))}
              {(recent ?? []).length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">لا توجد طلبات بعد.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
