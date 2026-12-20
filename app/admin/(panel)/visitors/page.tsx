import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { BarChart, ErrorBox, PageTitle, StatCard } from "@/components/admin/ui";

interface VS {
  days: number; views: number; visitors: number; orders: number;
  daily: { dy: string; visitors: number }[];
  by_wilaya: { code: number; name: string; visitors: number; orders: number }[];
  by_country: { country: string; visitors: number }[];
  by_source: { source: string; visitors: number }[];
  by_device: { device: string; visitors: number }[];
}
const DEVICE: Record<string, string> = { mobile: "هاتف", desktop: "حاسوب", tablet: "لوحي", unknown: "غير معروف" };

export default async function Visitors({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const days = [7, 30, 90].includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 30;
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase.rpc("visit_stats", { p_days: days });
  if (error || !data) {
    return (<><PageTitle title="الزوار" /><ErrorBox>تعذّر تحميل الإحصائيات: {error?.message}. طبّق ملف الترقية 800 (visits) في Supabase.</ErrorBox></>);
  }
  const s = data as VS;
  const conv = s.visitors ? ((s.orders / s.visitors) * 100).toFixed(1) : "0";
  const maxW = Math.max(1, ...s.by_wilaya.map((w) => w.visitors));

  return (
    <>
      <PageTitle title="الزوار">
        {[7, 30, 90].map((d) => <Link key={d} href={`/admin/visitors?days=${d}`} className={`${d === days ? "btn-primary" : "btn-ghost"} !py-2 text-sm`}>{d} يوم</Link>)}
      </PageTitle>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="زوار فريدون" value={s.visitors} />
        <StatCard label="مرات المشاهدة" value={s.views} />
        <StatCard label="الطلبات" value={s.orders} />
        <StatCard tone="money" label="نسبة التحويل (طلبات/زوار)" value={`${conv}%`} />
      </div>

      <section className="card mt-4 p-5">
        <h2 className="mb-3 text-lg font-extrabold">الزوار حسب اليوم</h2>
        <BarChart data={s.daily.slice(-14).map((d) => ({ label: d.dy, value: d.visitors }))} />
        {s.daily.length > 14 && <p className="mt-1 text-xs text-slate-500">يظهر آخر 14 يوماً.</p>}
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <section className="card overflow-x-auto p-5 xl:col-span-2">
          <h2 className="mb-3 text-lg font-extrabold">الزوار حسب الولاية</h2>
          <table className="w-full text-right text-sm">
            <thead className="text-slate-500"><tr><th className="py-2 font-bold">الولاية</th><th className="font-bold">الزوار</th><th className="font-bold">الطلبات</th><th className="w-1/3" /></tr></thead>
            <tbody>
              {s.by_wilaya.map((w) => (
                <tr key={w.code} className="border-t border-slate-100">
                  <td className="py-2 font-semibold">{w.code ? `${w.code} - ` : ""}{w.name}</td>
                  <td>{w.visitors}</td>
                  <td>{w.code ? w.orders : "—"}</td>
                  <td><div className="h-2 rounded-full bg-royal-700" style={{ width: `${(w.visitors / maxW) * 100}%` }} /></td>
                </tr>
              ))}
              {!s.by_wilaya.length && <tr><td colSpan={4} className="py-8 text-center text-slate-500">لا توجد زيارات بعد.</td></tr>}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-slate-500">الموقع تقديري من عنوان الإنترنت (IP) وقد يخطئ، خاصة مع شبكات الهاتف. «غير معروف» = لم نستطع تحديد الولاية.</p>
        </section>

        <div className="space-y-4">
          <List title="مصدر الزيارة" rows={s.by_source.map((r) => [r.source, r.visitors])} />
          <List title="الجهاز" rows={s.by_device.map((r) => [DEVICE[r.device] ?? r.device, r.visitors])} />
          <List title="الدولة" rows={s.by_country.map((r) => [r.country, r.visitors])} />
        </div>
      </div>
    </>
  );
}

function List({ title, rows }: { title: string; rows: [string, number][] }) {
  return (
    <section className="card p-5">
      <h2 className="mb-2 text-lg font-extrabold">{title}</h2>
      <ul className="space-y-1 text-sm">
        {rows.map(([k, v]) => <li key={k} className="flex justify-between"><span>{k}</span><b>{v}</b></li>)}
        {!rows.length && <li className="text-slate-500">—</li>}
      </ul>
    </section>
  );
}
