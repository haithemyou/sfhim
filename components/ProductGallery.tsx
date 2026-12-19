"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "./icons";

export default function ProductGallery({ images, alt }: { images: string[]; alt: string }) {
  const [i, setI] = useState(0);
  const [touchX, setTouchX] = useState<number | null>(null);
  if (images.length === 0) return null;
  const go = (n: number) => setI((n + images.length) % images.length);

  return (
    <div className="space-y-3">
      <div
        className="relative aspect-square overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 shadow-sm"
        onTouchStart={(e) => setTouchX(e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX === null) return;
          const dx = e.changedTouches[0].clientX - touchX;
          if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1)); // RTL: swipe left = next
          setTouchX(null);
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={images[i]}
          src={images[i]}
          alt={`${alt} - صورة ${i + 1}`}
          className="fade-up h-full w-full object-contain"
          fetchPriority={i === 0 ? "high" : "auto"}
        />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => go(i + 1)} aria-label="الصورة التالية"
              className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy-800 shadow hover:bg-white">
              <ChevronLeft />
            </button>
            <button type="button" onClick={() => go(i - 1)} aria-label="الصورة السابقة"
              className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy-800 shadow hover:bg-white">
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="صور المنتج">
          {images.map((src, idx) => (
            <button
              key={src + idx}
              type="button"
              role="tab"
              aria-selected={idx === i}
              onClick={() => setI(idx)}
              className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 bg-slate-50 transition sm:h-20 sm:w-20 ${idx === i ? "border-royal-700" : "border-transparent opacity-70 hover:opacity-100"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
