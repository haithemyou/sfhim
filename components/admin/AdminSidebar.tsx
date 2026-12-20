"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const LINKS = [
  { href: "/admin", label: "نظرة عامة", exact: true },
  { href: "/admin/orders", label: "الطلبات" },
  { href: "/admin/visitors", label: "الزوار" },
  { href: "/admin/shipping", label: "الشحن (Ecotrack)" },
  { href: "/admin/products", label: "المنتج" },
  { href: "/admin/offers", label: "العروض" },
  { href: "/admin/delivery", label: "أسعار التوصيل" },
  { href: "/admin/settings", label: "الإعدادات" },
];

export default function AdminSidebar({ storeName }: { storeName: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const nav = (
    <nav className="space-y-1 p-3">
      {LINKS.map((l) => {
        const active = l.exact ? path === l.href : path.startsWith(l.href);
        return (
          <Link key={l.href} href={l.href} onClick={() => setOpen(false)}
            className={`block rounded-xl px-4 py-3 font-bold transition ${active ? "bg-sun-500 text-navy-900" : "text-slate-200 hover:bg-white/10"}`}>
            {l.label}
          </Link>
        );
      })}
      <a href="/" target="_blank" className="mt-4 block rounded-xl px-4 py-3 text-sm text-slate-400 hover:bg-white/10">عرض المتجر ↗</a>
    </nav>
  );
  return (
    <>
      <div className="flex items-center justify-between bg-navy-900 px-4 py-3 text-white lg:hidden">
        <span className="font-black">{storeName} · الإدارة</span>
        <button onClick={() => setOpen((o) => !o)} aria-label="القائمة" aria-expanded={open} className="rounded-lg bg-white/10 px-3 py-1.5">☰</button>
      </div>
      {open && <div className="bg-navy-900 lg:hidden">{nav}</div>}
      <aside className="hidden w-60 shrink-0 bg-navy-900 text-white lg:block">
        <div className="sticky top-0">
          <div className="border-b border-white/10 p-5 text-xl font-black">{storeName}<div className="text-xs font-semibold text-slate-400">لوحة الإدارة</div></div>
          {nav}
        </div>
      </aside>
    </>
  );
}
