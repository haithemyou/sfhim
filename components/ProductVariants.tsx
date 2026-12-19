"use client";

import { COLORS } from "@/lib/constants";
import type { ColorId, SizeId } from "@/lib/types";

export interface VariantChoice {
  color: ColorId | "";
  size: SizeId | "";
}

interface Props {
  items: VariantChoice[];
  colors: ColorId[];
  sizes: SizeId[];
  errors: Record<string, string>;
  onChange: (index: number, patch: Partial<VariantChoice>) => void;
}

/** One color + size selector per shirt in the selected offer. */
export default function ProductVariants({ items, colors, sizes, errors, onChange }: Props) {
  return (
    <div className="space-y-3">
      {items.map((it, i) => {
        const err = errors[`color${i}`] || errors[`size${i}`];
        return (
          <fieldset
            key={i}
            data-error={err ? "true" : undefined}
            className={`rounded-2xl border bg-white p-4 ${err ? "border-red-400" : "border-slate-200"}`}
          >
            <legend className="flex items-center gap-2 px-2 text-base font-extrabold text-navy-900">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-royal-700 text-sm text-white">{i + 1}</span>
              القميص {i + 1}
            </legend>

            <div className="mb-1 text-sm font-semibold text-slate-600">اللون</div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`لون القميص ${i + 1}`}>
              {colors.map((c) => {
                const on = it.color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange(i, { color: c })}
                    className={`flex min-h-12 items-center gap-2 rounded-xl border-2 px-4 py-2 font-bold transition ${
                      on ? "border-royal-700 bg-royal-50 text-royal-800" : "border-slate-200 hover:border-royal-300"
                    }`}
                  >
                    <span
                      className="h-5 w-5 rounded-full border border-slate-300"
                      style={{ background: COLORS[c].hex }}
                    />
                    {COLORS[c].label}
                  </button>
                );
              })}
            </div>

            <div className="mb-1 mt-3 flex items-center justify-between text-sm font-semibold text-slate-600">
              <span>المقاس</span>
              <a href="#sizes" className="text-royal-700 underline underline-offset-2">دليل المقاسات</a>
            </div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={`مقاس القميص ${i + 1}`}>
              {sizes.map((s) => {
                const on = it.size === s;
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => onChange(i, { size: s })}
                    className={`min-h-12 min-w-14 rounded-xl border-2 px-4 py-2 font-extrabold transition ${
                      on ? "border-royal-700 bg-royal-700 text-white" : "border-slate-200 hover:border-royal-300"
                    }`}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
            {err && <p className="mt-2 text-sm font-semibold text-red-600" role="alert">{err}</p>}
          </fieldset>
        );
      })}
    </div>
  );
}
