import { FAQ as items } from "@/data/faq";
import { ChevronDown } from "./icons";

export default function FAQ() {
  return (
    <section id="faq" className="mx-auto max-w-3xl px-4 pb-16">
      <h2 className="text-center text-3xl font-black">الأسئلة الشائعة</h2>
      <div className="mt-6 space-y-3">
        {items.map((f) => (
          <details key={f.q} className="card group p-0 open:border-royal-700/40 open:shadow-md">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-lg font-extrabold">
              {f.q}
              <ChevronDown className="shrink-0 text-royal-700 transition group-open:rotate-180" />
            </summary>
            <p className="px-5 pb-5 leading-8 text-slate-700">{f.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
