import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { COLORS, DELIVERY_TYPE_LABEL, STATUS_META, STATUS_ORDER } from "@/lib/constants";
import { formatDateTime, formatDZD } from "@/lib/format";
import { normalizeWhatsAppNumber } from "@/lib/whatsapp";
import type { OrderRow } from "@/lib/types";
import ActionForm from "@/components/admin/ActionForm";
import { PageTitle, StatusBadge, SyncBadge } from "@/components/admin/ui";
import ShipmentSection from "./ShipmentSection";
import { retryOrderSync, saveNotes, setOrderStatus } from "../actions";

const STATUS_BUTTONS: Record<string, string> = {
  confirmed: "btn-primary", processing: "btn-ghost", shipped: "btn-ghost", delivered: "btn-wa", cancelled: "btn-ghost !text-red-700 !border-red-300",
};

export default async function OrderDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase } = await requireAdmin();
  const { data } = await supabase.from("orders").select("*, order_items(item_index,color,size,product_name)").eq("id", id).maybeSingle();
  if (!data) notFound();
  const o = data as OrderRow;
  const items = [...(o.order_items ?? [])].sort((a, b) => a.item_index - b.item_index);
  const waCustomer = normalizeWhatsAppNumber(o.customer_phone);

  return (
    <>
      <PageTitle title={`الطلب ${o.order_number}`}>
        <Link href="/admin/orders" className="btn-ghost !py-2 text-sm">← كل الطلبات</Link>
        <a href={`https://wa.me/${waCustomer}`} target="_blank" rel="noopener noreferrer" className="btn-wa !py-2 text-sm">مراسلة العميل</a>
        <a href={`tel:${o.customer_phone}`} className="btn-ghost !py-2 text-sm">اتصال</a>
      </PageTitle>

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card space-y-3 p-5 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-extrabold">تفاصيل الطلب</h2>
            <StatusBadge status={o.order_status} />
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Field k="الاسم" v={o.customer_name} />
            <Field k="الهاتف" v={<span dir="ltr">{o.customer_phone}</span>} />
            <Field k="الولاية" v={`${o.wilaya_code} - ${o.wilaya_name}`} />
            <Field k="البلدية" v={o.municipality_name} />
            <Field k="طريقة التوصيل" v={DELIVERY_TYPE_LABEL[o.delivery_type]} />
            <Field k="تاريخ الطلب" v={<span dir="ltr">{formatDateTime(o.created_at)}</span>} />
            <Field k="العرض" v={`${o.offer_name} (${o.quantity})`} />
          </dl>
          <div className="rounded-xl bg-slate-50 p-3">
            {items.map((i) => (
              <div key={i.item_index} className="flex justify-between py-1 text-sm">
                <span className="font-semibold">القميص {i.item_index}</span>
                <span className="font-bold">{COLORS[i.color]?.label} / {i.size}</span>
              </div>
            ))}
          </div>
          <dl className="space-y-1 border-t border-slate-100 pt-3 text-sm">
            <Field k="سعر المنتج" v={formatDZD(o.product_total)} />
            <Field k="سعر التوصيل" v={formatDZD(o.delivery_price)} />
            <div className="flex justify-between text-lg font-black"><dt>المجموع</dt><dd className="text-royal-700">{formatDZD(o.final_total)}</dd></div>
          </dl>
        </section>

        <div className="space-y-4">
          <section className="card p-5">
            <h2 className="mb-3 text-lg font-extrabold">تغيير الحالة</h2>
            <div className="flex flex-wrap gap-2">
              {STATUS_ORDER.filter((s) => s !== o.order_status && s !== "new").map((s) => (
                <ActionForm key={s} action={setOrderStatus} inline submitLabel={STATUS_META[s].label} submitClassName={`${STATUS_BUTTONS[s] ?? "btn-ghost"} !py-2 text-sm`}>
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="status" value={s} />
                </ActionForm>
              ))}
              {o.order_status !== "new" && (
                <ActionForm action={setOrderStatus} inline submitLabel="إرجاع إلى «جديد»" submitClassName="btn-ghost !py-2 text-sm">
                  <input type="hidden" name="id" value={o.id} />
                  <input type="hidden" name="status" value="new" />
                </ActionForm>
              )}
            </div>
            <p className="mt-3 text-xs text-slate-500">
              حدث Purchase في Meta يُرسل مرة واحدة فقط عند الوصول إلى الحالة المحددة في الإعدادات.
              {o.meta_purchase_sent_at && <b className="text-green-700"> (تم إرساله)</b>}
            </p>
          </section>

          <ShipmentSection order={o} supabase={supabase} />

          <section className="card p-5">
            <h2 className="mb-3 text-lg font-extrabold">ملاحظات داخلية</h2>
            <ActionForm action={saveNotes} submitLabel="حفظ الملاحظات">
              <input type="hidden" name="id" value={o.id} />
              <textarea name="notes" defaultValue={o.notes ?? ""} rows={4} maxLength={4000} className="field" placeholder="ملاحظات لا يراها العميل" />
            </ActionForm>
          </section>

          <section className="card p-5">
            <h2 className="mb-3 flex items-center justify-between text-lg font-extrabold">Google Sheets <SyncBadge status={o.sheet_sync_status} /></h2>
            <p className="text-sm text-slate-600">محاولات: {o.sheet_sync_attempts}{o.sheet_synced_at && <> · آخر مزامنة: <span dir="ltr">{formatDateTime(o.sheet_synced_at)}</span></>}</p>
            {o.sheet_sync_error && <p className="mt-2 break-words rounded-lg bg-red-50 p-2 text-xs text-red-700" dir="ltr">{o.sheet_sync_error}</p>}
            {o.sheet_sync_status !== "synced" && (
              <ActionForm action={retryOrderSync} submitLabel="إعادة المحاولة" submitClassName="btn-ghost !py-2 text-sm">
                <input type="hidden" name="id" value={o.id} />
              </ActionForm>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function Field({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="font-bold">{v}</dd></div>
  );
}
