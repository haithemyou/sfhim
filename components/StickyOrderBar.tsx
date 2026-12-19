"use client";

import { useEffect, useState } from "react";
import { formatDZD } from "@/lib/format";

/** Mobile-only sticky call-to-action. Hidden while the order form itself is on screen. */
export default function StickyOrderBar({ fromPrice }: { fromPrice: number }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const el = document.getElementById("order");
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setHidden(e.isIntersecting && e.intersectionRatio > 0.15), { threshold: [0, 0.15, 0.5] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      className={`fixed inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-white/95 p-3 shadow-[0_-8px_24px_rgba(11,21,48,0.12)] backdrop-blur transition-transform duration-300 md:hidden ${hidden ? "translate-y-full" : ""}`}
      style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
    >
      <a href="#order" className="btn-sun w-full !py-3.5 text-lg">
        اطلب الآن
        <span className="text-sm font-bold opacity-80">· ابتداءً من {formatDZD(fromPrice)}</span>
      </a>
    </div>
  );
}
