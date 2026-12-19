"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { normalizeArabic } from "@/lib/arabic";
import { ChevronDown } from "./icons";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
  hint?: string;
}

interface Props {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  error?: string;
  emptyText?: string;
}

/** Searchable, RTL-friendly select (works with Arabic spelling variants). */
export default function SearchSelect({ label, options, value, onChange, placeholder, disabled, loading, error, emptyText }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value);
  const filtered = useMemo(() => {
    const q = normalizeArabic(query);
    return q ? options.filter((o) => normalizeArabic(o.label).includes(q)) : options;
  }, [options, query]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) { setOpen(false); setQuery(""); }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const choose = (o: SelectOption) => {
    if (o.disabled) return;
    onChange(o.value);
    setOpen(false);
    setQuery("");
  };

  return (
    <div ref={wrap} className="relative" data-error={error ? "true" : undefined}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-navy-800">{label}</label>
      <div className="relative">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          disabled={disabled}
          value={open ? query : selected?.label ?? ""}
          placeholder={loading ? "جارٍ التحميل..." : placeholder}
          onFocus={() => { setOpen(true); setActive(0); }}
          onClick={() => setOpen(true)}
          onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, filtered.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter" && open) { e.preventDefault(); if (filtered[active]) choose(filtered[active]); }
            else if (e.key === "Escape") { setOpen(false); setQuery(""); }
          }}
          className={`field pl-10 ${error ? "field-error" : ""} ${disabled ? "bg-slate-100" : ""}`}
        />
        <ChevronDown className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 transition ${open ? "rotate-180" : ""}`} width={20} height={20} />
      </div>
      {open && !disabled && (
        <ul
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl"
        >
          {filtered.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">{emptyText ?? "لا توجد نتائج"}</li>}
          {filtered.map((o, idx) => (
            <li
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              aria-disabled={o.disabled}
              onMouseDown={(e) => { e.preventDefault(); choose(o); }}
              onMouseEnter={() => setActive(idx)}
              className={`flex cursor-pointer items-center justify-between gap-2 px-4 py-2.5 text-base ${
                o.disabled ? "cursor-not-allowed text-slate-400" : idx === active ? "bg-royal-50 text-royal-800" : ""
              } ${o.value === value ? "font-bold" : ""}`}
            >
              <span>{o.label}</span>
              {o.hint && <span className="text-xs text-slate-400">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="mt-1.5 text-sm font-semibold text-red-600" role="alert">{error}</p>}
    </div>
  );
}
