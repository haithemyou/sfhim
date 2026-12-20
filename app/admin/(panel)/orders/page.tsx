import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { applyOrderFilters, filtersToParams, ORDER_SELECT, PAGE_SIZE, type OrderFilters } from "@/lib/admin-orders";
import { COLORS, STATUS_META, STATUS_ORDER } from "@/lib/constants";
import { formatDateTime, formatDZD } from "@/lib/format";
import { shippingStatusLabel } from "@/lib/shipping-status";
import type { OrderRow } from "@/lib/types";
import wilayas from "@/data/wilayas.json";
import { ErrorBox, PageTitle, Pagination, StatusBadge, SyncBadge } from "@/components/admin/ui";

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function OrdersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const filters: OrderFilters = { q: one(sp.q), status: one(sp.status), wilaya: one(sp.wilaya), from: one(sp.from), to: one(sp.to) };
  const page = Math.max(1, parseInt(one(sp.page) || "1", 10) || 1);

  const { supabase } = await requireAdmin();
  const from = (page - 1) * PAGE_SIZE;
  const query = applyOrderFilters(supabase.from("orders").select(ORDER_SELECT, { count: "exact" }), filters)
    .order("created_at", { ascending: false }).range(from, from + PAGE_SIZE - 1);
  const { data, count, error } = await query;
  const orders = (data ?? []) as OrderRow[];
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const exportHref = `/admin/orders/export?${filtersToParams(filters)}`;
  const hrefFor = (p: number) => `/admin/orders?${filtersToParams({ ...filters, page: p })}`;

  return (
    <>
      <PageTitle title="الطلبات">
        <a href={exportHref} className="btn-ghost !py-2 text-sm">تصدير CSV (Excel)</a>
      </PageTitle>

      <form method="get" className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6">
        <input name="q" defaultValue={filters.q} placeholder="بحث: الاسم / الهاتف / رقم الطلب" className="field lg:col-span-2" />
        <select name="status" defaultValue={filters.status} className="field">
          <option value="">كل الحالات</option>
          {STATUS_ORDER.map((s) => <option key={s} value={s}>{STATUS_META[s].label}</option>)}
        </select>
        <select name="wilaya" defaultValue={filters.wilaya} className="field">
          <option value="">كل الولايات</option>
          {wilayas.map((w) => <option key={w.code} value={w.code}>{w.code} - {w.name_ar}</option>)}
        </select>
        <label className="text-xs font-bold text-slate-500">من تاريخ<input type="date" name="from" defaultValue={filters.from} className="field mt-1" /></label>
        <label className="text-xs font-bold text-slate-500">إلى تاريخ<input type="date" name="to" defaultValue={filters.to} className="field mt-1" /></label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-6">
          <button className="btn-primary !py-2 text-sm">بحث</button>
          <Link href="/admin/orders" className="btn-ghost !py-2 text-sm">مسح الفلاتر</Link>
          <span className="mr-auto self-center text-sm font-semibold text-slate-500">{count ?? 0} طلب</span>
        </div>
      </form>

      {error && <ErrorBox>{error.message}</ErrorBox>}

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[1250px] text-right text-sm">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              {["رقم الطلب", "العميل", "الهاتف", "الولاية", "البلدية", "العرض", "الألوان", "المقاسات", "المنتج", "التوصيل", "المجموع", "التاريخ", "الحالة", "الشحن", "Sheets"].map((h) => (
                <th key={h} className="whitespace-nowrap px-3 py-3 font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => {
              const items = [...(o.order_items ?? [])].sort((a, b) => a.item_index - b.item_index);
              return (
                <tr key={o.id} className="border-t border-slate-100 align-top hover:bg-slate-50">
                  <td className="whitespace-nowrap px-3 py-3"><Link href={`/admin/orders/${o.id}`} dir="ltr" className="font-bold text-royal-700 underline">{o.order_number}</Link></td>
                  <td className="px-3 py-3 font-semibold">{o.customer_name}</td>
                  <td className="whitespace-nowrap px-3 py-3" dir="ltr">{o.customer_phone}</td>
                  <td className="whitespace-nowrap px-3 py-3">{o.wilaya_name}</td>
                  <td className="px-3 py-3">{o.municipality_name}</td>
                  <td className="whitespace-nowrap px-3 py-3">{o.offer_name}</td>
                  <td className="whitespace-nowrap px-3 py-3">{items.map((i) => COLORS[i.color]?.label).join("، ")}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-bold">{items.map((i) => i.size).join("، ")}</td>
                  <td className="whitespace-nowrap px-3 py-3">{formatDZD(o.product_total)}</td>
                  <td className="whitespace-nowrap px-3 py-3">{formatDZD(o.delivery_price)}</td>
                  <td className="whitespace-nowrap px-3 py-3 font-extrabold">{formatDZD(o.final_total)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-slate-500" dir="ltr">{formatDateTime(o.created_at)}</td>
                  <td className="px-3 py-3"><StatusBadge status={o.order_status} /></td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs">{o.tracking_number ? <><span dir="ltr" className="font-bold">{o.tracking_number}</span><br />{o.shipping_state === "validated" ? shippingStatusLabel(o.shipping_status) : "بانتظار المصادقة"}</> : "—"}</td>
                  <td className="px-3 py-3"><SyncBadge status={o.sheet_sync_status} /></td>
                </tr>
              );
            })}
            {orders.length === 0 && <tr><td colSpan={15} className="px-4 py-10 text-center text-slate-500">لا توجد طلبات مطابقة.</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} totalPages={totalPages} hrefFor={hrefFor} />
    </>
  );
}
