import { SIZE_GUIDE } from "@/lib/constants";
import type { SizeId } from "@/lib/types";

export default function SizeGuide({ sizes }: { sizes: SizeId[] }) {
  return (
    <section id="sizes" className="mx-auto max-w-3xl px-4 py-14">
      <h2 className="text-center text-3xl font-black">دليل المقاسات</h2>
      <p className="mt-2 text-center text-slate-600">اختر المقاس المناسب حسب وزنك (بالكيلوغرام)</p>
      <div className="card mt-6 overflow-hidden">
        <table className="w-full text-center">
          <thead className="bg-royal-700 text-white">
            <tr><th className="px-4 py-3 text-lg">المقاس</th><th className="px-4 py-3 text-lg">الوزن</th></tr>
          </thead>
          <tbody>
            {sizes.map((s, i) => (
              <tr key={s} className={i % 2 ? "bg-slate-50" : ""}>
                <td className="px-4 py-3 text-xl font-black text-royal-700">{s}</td>
                <td className="px-4 py-3 font-semibold">{SIZE_GUIDE[s] ?? <span className="text-slate-500">تواصل معنا لمعرفة المقاس المناسب</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
