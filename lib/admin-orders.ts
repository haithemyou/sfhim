import { STATUS_ORDER } from "./constants";

export interface OrderFilters {
  q?: string;
  status?: string;
  wilaya?: string;
  from?: string;
  to?: string;
}

export const PAGE_SIZE = 25;
export const ORDER_SELECT = "*, order_items(item_index,color,size)";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Applies the admin list filters to a PostgREST query builder. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyOrderFilters(query: any, f: OrderFilters) {
  const q = (f.q ?? "").replace(/[,()%*\\"'`:]/g, " ").replace(/\s+/g, " ").trim();
  if (q) query = query.or(`customer_name.ilike.%${q}%,customer_phone.ilike.%${q}%,order_number.ilike.%${q}%`);
  if (f.status && (STATUS_ORDER as string[]).includes(f.status)) query = query.eq("order_status", f.status);
  if (f.wilaya && /^\d{1,2}$/.test(f.wilaya)) query = query.eq("wilaya_code", Number(f.wilaya));
  // Algeria is UTC+1 all year (no DST).
  if (f.from && DATE_RE.test(f.from)) query = query.gte("created_at", `${f.from}T00:00:00+01:00`);
  if (f.to && DATE_RE.test(f.to)) {
    const end = new Date(`${f.to}T00:00:00+01:00`);
    end.setUTCDate(end.getUTCDate() + 1);
    query = query.lt("created_at", end.toISOString());
  }
  return query;
}

export function filtersToParams(f: OrderFilters & { page?: number }) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, String(v));
  return p;
}

/** CSV cell, hardened against spreadsheet formula injection. */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
