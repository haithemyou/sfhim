import type { AdminContext } from "@/lib/auth";
import { ecotrackTokenConfigured, EcotrackError, getCommunes, matchCommune, shipWilayaCode, SHIP_AS, type EcoCommune } from "@/lib/ecotrack";
import { getShippingConfig, shippingReady } from "@/lib/shipping-config";
import { shippingStatusLabel } from "@/lib/shipping-status";
import { formatDateTime } from "@/lib/format";
import type { OrderRow } from "@/lib/types";
import Link from "next/link";
import ActionForm from "@/components/admin/ActionForm";
import { deleteShipment, pushShipment, refreshShipment, validateShipment } from "../shipping-actions";

export default async function ShipmentSection({ order: o, supabase }: { order: OrderRow; supabase: AdminContext["supabase"] }) {
  const cfg = await getShippingConfig(supabase);
  const ready = shippingReady(cfg);

  if (!ready && !o.tracking_number) {
    return (
      <section className="card p-5">
        <h2 className="mb-2 text-lg font-extrabold">شركة التوصيل (Ecotrack)</h2>
        <p className="text-sm text-slate-600">
          الربط غير مفعّل. {!cfg.tokenConfigured && "ECOTRACK_API_TOKEN غير مضاف. "}
          <Link href="/admin/shipping" className="font-bold text-royal-700 underline">إعداد الشحن</Link>
        </p>
      </section>
    );
  }

  if (o.tracking_number) {
    const validated = o.shipping_state === "validated";
    return (
      <section className="card space-y-3 p-5">
        <h2 className="flex items-center justify-between text-lg font-extrabold">
          شركة التوصيل (Ecotrack)
          <span className={`rounded-full px-3 py-1 text-xs font-extrabold ${validated ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"}`}>{validated ? "مصادَق عليها" : "منشأة — بانتظار المصادقة"}</span>
        </h2>
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between"><dt className="text-slate-500">رقم التتبع</dt><dd className="font-black" dir="ltr">{o.tracking_number}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-500">حالة الشحن</dt><dd className="font-bold">{shippingStatusLabel(o.shipping_status)}</dd></div>
          {o.shipping_checked_at && <div className="flex justify-between"><dt className="text-slate-500">آخر تحديث</dt><dd dir="ltr">{formatDateTime(o.shipping_checked_at)}</dd></div>}
        </dl>
        {o.shipping_error && <p className="break-words rounded-lg bg-red-50 p-2 text-xs text-red-700">{o.shipping_error}</p>}
        {ready && (
          <div className="flex flex-wrap items-start gap-2">
            {!validated && (
              <ActionForm action={validateShipment} inline submitLabel="مصادقة وتسليم للشركة" submitClassName="btn-primary !py-2 text-sm">
                <input type="hidden" name="id" value={o.id} />
                <label className="flex items-center gap-1 text-xs font-bold"><input type="checkbox" name="ask_collection" /> طلب جمع الطرد</label>
              </ActionForm>
            )}
            {validated && (
              <ActionForm action={refreshShipment} inline submitLabel="تحديث الحالة" submitClassName="btn-ghost !py-2 text-sm">
                <input type="hidden" name="id" value={o.id} />
              </ActionForm>
            )}
            <a href={`/admin/orders/${o.id}/label`} target="_blank" rel="noopener noreferrer" className="btn-ghost !py-2 text-sm">طباعة الملصق (PDF)</a>
            {!validated && (
              <ActionForm action={deleteShipment} inline submitLabel="حذف من الشركة" submitClassName="btn-ghost !py-2 text-sm !text-red-700 !border-red-300">
                <input type="hidden" name="id" value={o.id} />
              </ActionForm>
            )}
          </div>
        )}
        {!validated && <p className="text-xs text-slate-500">الطلبية لا تُشحن فعلياً حتى تضغط «مصادقة». قبلها يمكنك حذفها وتصحيحها.</p>}
      </section>
    );
  }

  // Not pushed yet: let the admin confirm the commune as written in the courier's own list.
  const ship = shipWilayaCode(o.wilaya_code);
  let communes: EcoCommune[] = [];
  let loadError = "";
  if (ship) {
    try { communes = await getCommunes(cfg.baseUrl!, ship); }
    catch (e) { loadError = e instanceof EcotrackError ? e.message : (e as Error).message; }
  }
  const [{ data: w }, { data: c }] = await Promise.all([
    supabase.from("wilayas").select("name_fr").eq("code", o.wilaya_code).maybeSingle(),
    supabase.from("communes").select("name_fr").eq("wilaya_code", o.wilaya_code).eq("name_ar", o.municipality_name).maybeSingle(),
  ]);
  const communeFr = c?.name_fr ?? o.municipality_name;
  const { exact, suggestions } = matchCommune(communeFr, communes);
  const selected = exact?.nom ?? "";
  const defaultAddress = `${communeFr}, ${w?.name_fr ?? o.wilaya_name}`;

  return (
    <section className="card p-5">
      <h2 className="mb-3 text-lg font-extrabold">شركة التوصيل (Ecotrack)</h2>
      {o.wilaya_code > 58 && ship && (
        <p className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">هذه الولاية الجديدة ({o.wilaya_name}) تُرسل لشركة التوصيل باسم الولاية الأم رقم {SHIP_AS[o.wilaya_code]}.</p>
      )}
      {loadError && <p className="mb-3 rounded-lg bg-red-50 p-2 text-xs text-red-700">{loadError}</p>}
      {!loadError && !exact && (
        <p className="mb-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
          لم نجد البلدية «{communeFr}» بنفس الكتابة عند الشركة. اختر الصحيحة من القائمة{suggestions.length ? ` (اقتراحات: ${suggestions.map((s) => s.nom).join("، ")})` : ""}.
        </p>
      )}
      <ActionForm action={pushShipment} submitLabel="إرسال إلى شركة التوصيل">
        <input type="hidden" name="id" value={o.id} />
        <input type="hidden" name="delivery_type" value={o.delivery_type} />
        <div className="space-y-3 text-sm">
          <label className="block font-bold">البلدية عند الشركة
            <select name="commune" defaultValue={selected} required className="field mt-1.5" disabled={!communes.length}>
              <option value="" disabled>اختر…</option>
              {communes.map((x) => <option key={x.nom} value={x.nom}>{x.nom}{o.delivery_type === "office" && !x.has_stop_desk ? " (بدون مكتب)" : ""}</option>)}
            </select>
          </label>
          <label className="block font-bold">العنوان
            <input name="adresse" defaultValue={defaultAddress} maxLength={255} required className="field mt-1.5" />
            <span className="mt-1 block text-xs font-normal text-slate-500">لا نجمع عنواناً من العميل، لذلك يُرسل اسم البلدية والولاية. عدّله إن لزم.</span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-bold">الوزن (كغ) — اختياري<input name="weight" type="number" step="0.1" min="0.1" max="99" className="field mt-1.5" dir="ltr" /></label>
            <label className="block font-bold">ملاحظة للشركة<input name="remarque" maxLength={200} className="field mt-1.5" /></label>
          </div>
          <p className="text-xs text-slate-500">المبلغ المحصّل: <b>{o.final_total}</b> دج · النوع: {o.delivery_type === "office" ? "مكتب (Stop desk)" : "منزل"}{!ecotrackTokenConfigured() && " · التوكن غير مضاف!"}</p>
        </div>
      </ActionForm>
    </section>
  );
}
