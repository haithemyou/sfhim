import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { SHIP_AS } from "@/lib/ecotrack";
import { getShippingConfig, shippingReady } from "@/lib/shipping-config";
import { shippingStatusLabel } from "@/lib/shipping-status";
import { formatDateTime } from "@/lib/format";
import ActionForm from "@/components/admin/ActionForm";
import { PageTitle } from "@/components/admin/ui";
import { refreshAllShipments } from "../orders/shipping-actions";
import { saveShippingSettings, testEcotrack } from "./actions";

export default async function ShippingPage() {
  const { supabase } = await requireAdmin();
  const cfg = await getShippingConfig(supabase);
  const { data: recent } = await supabase.from("orders")
    .select("id,order_number,customer_name,wilaya_name,tracking_number,shipping_state,shipping_status,shipping_checked_at,order_status")
    .not("tracking_number", "is", null).order("shipping_pushed_at", { ascending: false }).limit(30);
  const { count: ready } = await supabase.from("orders").select("id", { count: "exact", head: true })
    .in("order_status", ["confirmed", "processing"]).is("tracking_number", null);

  const checks = [
    { ok: cfg.tokenConfigured, label: "ECOTRACK_API_TOKEN (في متغيرات البيئة — سري)" },
    { ok: !!cfg.baseUrl, label: "رابط شركة التوصيل صالح" },
    { ok: cfg.enabled, label: "الربط مفعّل" },
  ];

  return (
    <>
      <PageTitle title="الشحن — Ecotrack" />
      <div className="grid gap-4 xl:grid-cols-3">
        <section className="card p-5 xl:col-span-2">
          <ActionForm action={saveShippingSettings} submitLabel="حفظ">
            <h2 className="mb-3 text-lg font-extrabold">إعدادات شركة التوصيل</h2>
            <div className="space-y-3 text-sm">
              <label className="block font-bold">رابط شركة التوصيل
                <input name="ecotrack_base_url" defaultValue={cfg.baseUrlRaw} dir="ltr" placeholder="https://your-company.ecotrack.dz" className="field mt-1.5 text-right" />
                <span className="mt-1 block text-xs font-normal text-slate-500">لكل شركة توصيل رابطها الخاص على ecotrack.dz (تجده في لوحة الشركة). يُقبل فقط نطاق ecotrack.dz.</span>
              </label>
              <label className="block font-bold">اسم المتجر عند الشركة (boutique) — اختياري
                <input name="ecotrack_boutique" defaultValue={cfg.boutique} maxLength={80} className="field mt-1.5" />
              </label>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="ecotrack_enabled" defaultChecked={cfg.enabled} className="h-5 w-5" /> تفعيل الربط</label>
              <label className="flex items-center gap-2 font-bold"><input type="checkbox" name="ecotrack_auto_delivered" defaultChecked={cfg.autoDelivered} className="h-5 w-5" /> عند «تم التوصيل» عند الشركة، حوّل الطلبية تلقائياً إلى «تم التسليم»</label>
              <p className="text-xs text-slate-500">التحويل التلقائي يُرسل أيضاً حدث Purchase إلى Meta إن كانت حالته «تم التسليم». التحديث يتم عند الضغط على «تحديث كل الشحنات».</p>
            </div>
          </ActionForm>
        </section>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-3 text-lg font-extrabold">الحالة</h2>
            <ul className="space-y-2 text-sm">
              {checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2"><span className={`font-black ${c.ok ? "text-green-600" : "text-amber-600"}`}>{c.ok ? "✓" : "○"}</span><span className={c.ok ? "" : "text-slate-500"}>{c.label}</span></li>
              ))}
            </ul>
            <div className="mt-4 space-y-3">
              <ActionForm action={testEcotrack} submitLabel="اختبار الاتصال" submitClassName="btn-ghost !py-2 text-sm" />
              {shippingReady(cfg) && <ActionForm action={refreshAllShipments} submitLabel="تحديث كل الشحنات (حتى 40)" submitClassName="btn-ghost !py-2 text-sm" />}
            </div>
          </section>
          <section className="card p-5 text-sm">
            <p><b>{ready ?? 0}</b> طلبية مؤكدة/قيد التجهيز لم تُرسل بعد لشركة التوصيل. <Link href="/admin/orders?status=confirmed" className="font-bold text-royal-700 underline">عرض</Link></p>
            <p className="mt-3 text-xs text-slate-500">الولايات الجديدة (59–69) تُرسل لشركات التوصيل باسم الولاية الأم: {Object.entries(SHIP_AS).map(([n, p]) => `${n}→${p}`).join("، ")}.</p>
          </section>
        </div>
      </div>

      <h2 className="mb-3 mt-8 text-xl font-extrabold">آخر الشحنات</h2>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[700px] text-right text-sm">
          <thead className="bg-slate-50 text-slate-500"><tr>{["الطلب", "العميل", "الولاية", "رقم التتبع", "المصادقة", "حالة الشحن", "آخر تحديث"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-3 font-bold">{h}</th>)}</tr></thead>
          <tbody>
            {(recent ?? []).map((o) => (
              <tr key={o.id} className="border-t border-slate-100">
                <td className="px-3 py-3"><Link href={`/admin/orders/${o.id}`} dir="ltr" className="font-bold text-royal-700 underline">{o.order_number}</Link></td>
                <td className="px-3 py-3">{o.customer_name}</td>
                <td className="px-3 py-3">{o.wilaya_name}</td>
                <td className="px-3 py-3" dir="ltr">{o.tracking_number}</td>
                <td className="px-3 py-3">{o.shipping_state === "validated" ? "✓" : "بانتظار"}</td>
                <td className="px-3 py-3 font-bold">{shippingStatusLabel(o.shipping_status)}</td>
                <td className="px-3 py-3 text-slate-500" dir="ltr">{o.shipping_checked_at ? formatDateTime(o.shipping_checked_at) : "—"}</td>
              </tr>
            ))}
            {!recent?.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-slate-500">لا توجد شحنات بعد.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
