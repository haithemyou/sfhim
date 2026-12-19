import { requireAdmin } from "@/lib/auth";
import type { Offer } from "@/lib/types";
import ActionForm from "@/components/admin/ActionForm";
import { PageTitle } from "@/components/admin/ui";
import { updateOffer } from "./actions";

export default async function OffersPage() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("offers").select("*").order("sort_order");
  const offers = (data ?? []) as Offer[];

  return (
    <>
      <PageTitle title="العروض" />
      <p className="mb-4 text-sm text-slate-600">الأسعار بالدينار الجزائري. «سعر المرجع» يظهر مشطوباً، و«نص التوفير» يظهر في شارة صفراء. التغييرات تظهر في المتجر خلال ثوانٍ.</p>
      <div className="grid gap-4 xl:grid-cols-2">
        {offers.map((o) => (
          <section key={o.id} className="card p-5">
            <ActionForm action={updateOffer} submitLabel="حفظ العرض">
              <input type="hidden" name="id" value={o.id} />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="اسم العرض" name="name" def={o.name} required />
                <Field label="عدد القمصان (1 - 3)" name="quantity" def={o.quantity} type="number" required />
                <Field label="السعر (دج)" name="price" def={o.price} type="number" required />
                <Field label="سعر المرجع قبل التخفيض (دج)" name="reference_price" def={o.reference_price ?? ""} type="number" />
                <Field label="قيمة التوفير (دج)" name="savings" def={o.savings ?? ""} type="number" />
                <Field label="نص التوفير" name="savings_label" def={o.savings_label ?? ""} ph="وفّر 700 دج" />
                <Field label="نص الشارة" name="badge_text" def={o.badge_text ?? ""} ph="العرض الأكثر طلباً" />
                <Field label="الترتيب" name="sort_order" def={o.sort_order} type="number" />
              </div>
              <div className="mt-3 flex flex-wrap gap-5 font-bold">
                <label className="flex items-center gap-2"><input type="checkbox" name="is_featured" defaultChecked={o.is_featured} className="h-5 w-5" /> عرض مميز (شارة صفراء)</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={o.is_active} className="h-5 w-5" /> مفعّل</label>
              </div>
            </ActionForm>
          </section>
        ))}
      </div>
    </>
  );
}

function Field({ label, name, def, type = "text", required, ph }: { label: string; name: string; def: string | number; type?: string; required?: boolean; ph?: string }) {
  return (
    <label className="block text-sm font-bold">{label}
      <input name={name} type={type} defaultValue={def} required={required} placeholder={ph} min={type === "number" ? 0 : undefined} inputMode={type === "number" ? "numeric" : undefined} className="field mt-1.5" />
    </label>
  );
}
