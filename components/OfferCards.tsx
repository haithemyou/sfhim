"use client";

import { formatDZD } from "@/lib/format";
import type { Offer } from "@/lib/types";
import { CheckIcon } from "./icons";

interface Props {
  offers: Offer[];
  selectedId: number;
  onSelect: (offer: Offer) => void;
}

export default function OfferCards({ offers, selectedId, onSelect }: Props) {
  return (
    <div role="radiogroup" aria-label="اختر العرض" className="grid gap-3 sm:grid-cols-3">
      {offers.map((o) => {
        const selected = o.id === selectedId;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onSelect(o)}
            className={`relative rounded-2xl border-2 p-4 pt-5 text-right transition ${
              selected
                ? "border-royal-700 bg-royal-50 shadow-lg shadow-royal-700/10"
                : "border-slate-200 bg-white hover:border-royal-300"
            } ${o.is_featured ? "mt-3 sm:mt-0" : ""}`}
          >
            {o.is_featured && o.badge_text && (
              <span className="absolute -top-3 right-4 rounded-full bg-sun-500 px-3 py-1 text-xs font-extrabold text-navy-900 shadow">
                {o.badge_text}
              </span>
            )}
            <span
              className={`absolute left-3 top-3 flex h-6 w-6 items-center justify-center rounded-full border-2 ${
                selected ? "border-royal-700 bg-royal-700 text-white" : "border-slate-300 text-transparent"
              }`}
            >
              <CheckIcon width={14} height={14} strokeWidth={3} />
            </span>
            <div className="text-lg font-extrabold text-navy-900">{o.name}</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-black text-royal-700">{formatDZD(o.price)}</span>
              {o.reference_price ? (
                <span className="text-sm text-slate-400 line-through">{formatDZD(o.reference_price)}</span>
              ) : null}
            </div>
            {o.savings_label ? (
              <span className="mt-2 inline-block rounded-lg bg-sun-100 px-2.5 py-1 text-sm font-extrabold text-navy-900 ring-1 ring-sun-500/60">
                {o.savings_label}
              </span>
            ) : (
              <span className="mt-2 inline-block text-sm text-slate-500">
                {o.quantity === 1 ? "قطعة واحدة" : `${o.quantity} قطع`}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
