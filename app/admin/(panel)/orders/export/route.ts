import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/auth";
import { applyOrderFilters, csvCell, ORDER_SELECT } from "@/lib/admin-orders";
import { COLORS, DELIVERY_TYPE_LABEL, STATUS_META } from "@/lib/constants";
import { formatDateTimeSheet } from "@/lib/format";
import type { OrderRow } from "@/lib/types";

export const dynamic = "force-dynamic";

/** CSV export of the (filtered) orders. UTF-8 with BOM so Excel shows Arabic correctly. */
export async function GET(req: NextRequest) {
  const admin = await getAdmin();
  if (!admin) return new NextResponse("Forbidden", { status: 403 });

  const sp = req.nextUrl.searchParams;
  const filters = { q: sp.get("q") ?? "", status: sp.get("status") ?? "", wilaya: sp.get("wilaya") ?? "", from: sp.get("from") ?? "", to: sp.get("to") ?? "" };

  const rows: OrderRow[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await applyOrderFilters(admin.supabase.from("orders").select(ORDER_SELECT), filters)
      .order("created_at", { ascending: false }).range(from, from + 999);
    if (error) return new NextResponse("Export failed: " + error.message, { status: 500 });
    rows.push(...((data ?? []) as OrderRow[]));
    if ((data ?? []).length < 1000) break;
  }

  const head = ["رقم الطلب", "التاريخ", "الاسم", "الهاتف", "الولاية", "البلدية", "التوصيل", "العرض", "الكمية",
    "القميص 1 - اللون", "القميص 1 - المقاس", "القميص 2 - اللون", "القميص 2 - المقاس", "القميص 3 - اللون", "القميص 3 - المقاس",
    "سعر المنتج", "سعر التوصيل", "المجموع", "الحالة", "ملاحظات"];
  const lines = [head.map(csvCell).join(",")];
  for (const o of rows) {
    const it = [...(o.order_items ?? [])].sort((a, b) => a.item_index - b.item_index);
    const col = (i: number) => (it[i] ? COLORS[it[i].color]?.label ?? it[i].color : "");
    const sz = (i: number) => it[i]?.size ?? "";
    const cells = [
      csvCell(o.order_number), csvCell(formatDateTimeSheet(o.created_at)), csvCell(o.customer_name),
      `="${o.customer_phone.replace(/\D/g, "")}"`, // validated digits; keeps the leading zero in Excel
      csvCell(o.wilaya_name), csvCell(o.municipality_name), csvCell(DELIVERY_TYPE_LABEL[o.delivery_type]),
      csvCell(o.offer_name), csvCell(o.quantity),
      csvCell(col(0)), csvCell(sz(0)), csvCell(col(1)), csvCell(sz(1)), csvCell(col(2)), csvCell(sz(2)),
      csvCell(o.product_total), csvCell(o.delivery_price), csvCell(o.final_total),
      csvCell(STATUS_META[o.order_status].label), csvCell(o.notes ?? ""),
    ];
    lines.push(cells.join(","));
  }
  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse("\uFEFF" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="orders-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
