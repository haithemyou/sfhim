import Link from "next/link";
import { STATUS_META, SYNC_META } from "@/lib/constants";
import type { OrderStatus } from "@/lib/types";

export function StatusBadge({ status }: { status: OrderStatus }) {
  const m = STATUS_META[status];
  return <span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-extrabold ${m.badge}`}>{m.label}</span>;
}

export function SyncBadge({ status }: { status: keyof typeof SYNC_META }) {
  const m = SYNC_META[status];
  return <span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-extrabold ${m.badge}`}>{m.label}</span>;
}

export function StatCard({ label, value, tone = "default" }: { label: string; value: string | number; tone?: "default" | "money" }) {
  return (
    <div className={`rounded-2xl border p-4 ${tone === "money" ? "border-royal-700/20 bg-royal-50" : "border-slate-200 bg-white"}`}>
      <div className="text-sm font-semibold text-slate-500">{label}</div>
      <div className={`mt-1 text-3xl font-black ${tone === "money" ? "text-royal-700" : "text-navy-900"}`}>{value}</div>
    </div>
  );
}

export function PageTitle({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-black">{title}</h1>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 font-semibold text-red-800">{children}</div>;
}

export function Pagination({ page, totalPages, hrefFor }: { page: number; totalPages: number; hrefFor: (p: number) => string }) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-center gap-3 text-sm font-bold">
      {page > 1 ? <Link className="btn-ghost !px-4 !py-2" href={hrefFor(page - 1)}>السابق</Link> : <span />}
      <span>صفحة {page} من {totalPages}</span>
      {page < totalPages ? <Link className="btn-ghost !px-4 !py-2" href={hrefFor(page + 1)}>التالي</Link> : <span />}
    </div>
  );
}

/** Dependency-free SVG bar chart (orders per day). */
export function BarChart({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const W = 560, H = 180, pad = 24, bw = (W - pad * 2) / data.length;
  return (
    <svg viewBox={`0 0 ${W} ${H + 28}`} className="w-full" role="img" aria-label="عدد الطلبات خلال آخر 14 يوماً">
      {[0, 0.5, 1].map((t) => (
        <line key={t} x1={pad} x2={W - pad} y1={H - t * (H - 16)} y2={H - t * (H - 16)} stroke="#e2e8f0" strokeDasharray="4 4" />
      ))}
      {data.map((d, i) => {
        const h = (d.value / max) * (H - 16);
        const x = pad + i * bw + bw * 0.15;
        return (
          <g key={i}>
            <rect x={x} y={H - h} width={bw * 0.7} height={h} rx={4} fill="#1a3a9f" />
            {d.value > 0 && <text x={x + bw * 0.35} y={H - h - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#14203d">{d.value}</text>}
            <text x={x + bw * 0.35} y={H + 16} textAnchor="middle" fontSize="10" fill="#64748b">{d.label}</text>
          </g>
        );
      })}
    </svg>
  );
}
