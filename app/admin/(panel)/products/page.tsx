import { requireAdmin } from "@/lib/auth";
import { ALL_COLORS, ALL_SIZES, COLORS } from "@/lib/constants";
import type { Product } from "@/lib/types";
import ActionForm from "@/components/admin/ActionForm";
import { ErrorBox, PageTitle } from "@/components/admin/ui";
import { imageOp, updateProduct, uploadImages } from "./actions";

export default async function ProductsPage() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("products").select("*").order("created_at").limit(1).maybeSingle();
  if (!data) return (<><PageTitle title="المنتج" /><ErrorBox>لا يوجد منتج في قاعدة البيانات. طبّق ملفات الهجرة (seed).</ErrorBox></>);
  const p = data as Product;

  return (
    <>
      <PageTitle title="المنتج" />
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 text-lg font-extrabold">معلومات المنتج</h2>
          <ActionForm action={updateProduct} submitLabel="حفظ المنتج">
            <input type="hidden" name="id" value={p.id} />
            <div className="space-y-4">
              <label className="block text-sm font-bold">اسم المنتج
                <input name="name" defaultValue={p.name} required maxLength={200} className="field mt-1.5" /></label>
              <label className="block text-sm font-bold">الوصف
                <textarea name="description" defaultValue={p.description} rows={5} maxLength={2000} className="field mt-1.5" /></label>
              <fieldset>
                <legend className="mb-1.5 text-sm font-bold">الألوان المتاحة</legend>
                <div className="flex flex-wrap gap-3">
                  {ALL_COLORS.map((c) => (
                    <label key={c} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
                      <input type="checkbox" name="colors" value={c} defaultChecked={p.colors.includes(c)} /> {COLORS[c].label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-1.5 text-sm font-bold">المقاسات المتاحة</legend>
                <div className="flex flex-wrap gap-3">
                  {ALL_SIZES.map((s) => (
                    <label key={s} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 font-bold">
                      <input type="checkbox" name="sizes" value={s} defaultChecked={p.sizes.includes(s)} /> {s}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-center gap-2 font-bold">
                <input type="checkbox" name="is_active" defaultChecked={p.is_active} className="h-5 w-5" /> المنتج مفعّل (ظاهر في المتجر)
              </label>
            </div>
          </ActionForm>
        </section>

        <section className="card p-5">
          <h2 className="mb-4 text-lg font-extrabold">صور المنتج ({p.images.length})</h2>
          <p className="mb-3 text-sm text-slate-500">الصورة الأولى هي الصورة الرئيسية. الحد الأقصى 4 ميغابايت للصورة (JPG / PNG / WebP).</p>
          <ul className="space-y-3">
            {p.images.map((src, i) => (
              <li key={src + i} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="" className="h-20 w-20 shrink-0 rounded-lg bg-slate-50 object-contain" />
                <div className="min-w-0 flex-1 text-xs text-slate-500">{i === 0 ? <b className="text-green-700">الصورة الرئيسية</b> : `صورة ${i + 1}`}</div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ...(i > 0 ? [["main", "رئيسية"], ["up", "▲"]] : []),
                    ...(i < p.images.length - 1 ? [["down", "▼"]] : []),
                    ["remove", "حذف"],
                  ].map(([op, label]) => (
                    <ActionForm key={op} action={imageOp} inline submitLabel={label}
                      submitClassName={`btn-ghost !px-3 !py-1.5 text-xs ${op === "remove" ? "!text-red-700" : ""}`}>
                      <input type="hidden" name="id" value={p.id} /><input type="hidden" name="index" value={i} /><input type="hidden" name="op" value={op} />
                    </ActionForm>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <ActionForm action={uploadImages} encType="multipart/form-data" submitLabel="رفع الصور" className="mt-5 border-t border-slate-100 pt-4">
            <input type="hidden" name="id" value={p.id} />
            <input type="file" name="files" accept="image/jpeg,image/png,image/webp" multiple className="field" />
          </ActionForm>
        </section>
      </div>
    </>
  );
}
