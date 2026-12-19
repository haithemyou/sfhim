import { requireAdmin } from "@/lib/auth";
import type { DeliveryRow } from "@/lib/types";
import ActionForm from "@/components/admin/ActionForm";
import { PageTitle } from "@/components/admin/ui";
import { updateDelivery } from "./actions";

export default async function DeliveryPage() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("delivery_prices").select("wilaya_code,wilaya_name,home_price,office_price,is_active").order("wilaya_code");
  const rows = (data ?? []) as DeliveryRow[];
  const missing = rows.filter((r) => r.home_price === null && r.office_price === null).length;

  return (
    <>
      <PageTitle title="أسعار التوصيل" />
      <p className="mb-2 text-sm text-slate-600">
        حدّد سعر التوصيل لكل ولاية (دج). اترك الخانة فارغة إذا كان هذا النوع من التوصيل غير متوفر. الولاية غير المفعّلة لا يمكن الطلب منها.
      </p>
      {missing > 0 && (
        <p className="mb-4 rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">
          {missing} ولاية بدون أي سعر — لن يستطيع الزبائن الطلب منها حتى تضيف الأسعار.
        </p>
      )}
      <div className="card divide-y divide-slate-100">
        <div className="hidden grid-cols-[3rem_1fr_8rem_8rem_6rem_auto] gap-3 bg-slate-50 px-4 py-2 text-xs font-bold text-slate-500 md:grid">
          <span>#</span><span>الولاية</span><span>للمنزل (دج)</span><span>للمكتب (دج)</span><span>مفعّلة</span><span />
        </div>
        {rows.map((r) => (
          <ActionForm key={r.wilaya_code} action={updateDelivery} inline submitLabel="حفظ" submitClassName="btn-primary !px-4 !py-2 text-sm"
            className="grid grid-cols-2 items-center gap-3 px-4 py-3 md:grid-cols-[3rem_1fr_8rem_8rem_6rem_auto]">
            <input type="hidden" name="wilaya_code" value={r.wilaya_code} />
            <span className="font-black text-slate-400">{r.wilaya_code}</span>
            <span className="font-bold">{r.wilaya_name}{r.home_price === null && r.office_price === null && <em className="mr-2 text-xs font-bold not-italic text-amber-700">بدون سعر</em>}</span>
            <input name="home_price" type="number" min={0} inputMode="numeric" defaultValue={r.home_price ?? ""} placeholder="غير متوفر" aria-label={`سعر التوصيل للمنزل - ${r.wilaya_name}`} className="field !py-2" />
            <input name="office_price" type="number" min={0} inputMode="numeric" defaultValue={r.office_price ?? ""} placeholder="غير متوفر" aria-label={`سعر التوصيل للمكتب - ${r.wilaya_name}`} className="field !py-2" />
            <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="is_active" defaultChecked={r.is_active} className="h-5 w-5" /> مفعّلة</label>
          </ActionForm>
        ))}
      </div>
    </>
  );
}
