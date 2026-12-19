"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { COLORS, DELIVERY_TYPE_LABEL } from "@/lib/constants";
import { formatDZD } from "@/lib/format";
import { buildOrderWhatsAppMessage } from "@/lib/whatsapp";
import type { OrderSummaryDTO } from "@/lib/types";
import { LAST_ORDER_KEY } from "./OrderForm";
import { CheckIcon } from "./icons";
import WhatsAppButton from "./WhatsAppButton";

export default function ThankYou({ storeName, fallbackWhatsapp }: { storeName: string; fallbackWhatsapp: string }) {
  const [state, setState] = useState<"loading" | "empty" | { order: OrderSummaryDTO; whatsapp: string }>("loading");

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(LAST_ORDER_KEY);
      setState(raw ? JSON.parse(raw) : "empty");
    } catch {
      setState("empty");
    }
  }, []);

  if (state === "loading") return <div className="min-h-dvh" />;

  if (state === "empty") {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-3xl font-black">{storeName}</h1>
        <p className="text-slate-600">لا توجد طلبية حديثة لعرضها. إذا قمت بطلب للتو فتواصل معنا وسنساعدك.</p>
        <WhatsAppButton number={fallbackWhatsapp} label="تواصل معنا عبر WhatsApp" />
        <Link href="/" className="btn-primary">العودة إلى المتجر</Link>
      </main>
    );
  }

  const { order, whatsapp } = state;
  const wa = whatsapp || fallbackWhatsapp;

  return (
    <main className="min-h-dvh bg-gradient-to-b from-green-50 to-white px-4 py-10">
      <div className="mx-auto max-w-xl space-y-6">
        <div className="fade-up text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-green-600 text-white shadow-lg shadow-green-600/30">
            <CheckIcon width={44} height={44} strokeWidth={3} />
          </div>
          <h1 className="mt-5 text-4xl font-black text-green-700">شكراً على طلبكم!</h1>
          <p className="mt-2 text-lg text-slate-700">تم استلام طلبكم بنجاح. نشكركم على ثقتكم بنا.</p>
        </div>

        <div className="card space-y-1 p-5 text-center">
          <div className="text-sm font-semibold text-slate-500">رقم الطلبية</div>
          <div dir="ltr" className="text-3xl font-black tracking-wide text-royal-700">{order.order_number}</div>
          <div className="text-sm text-slate-500">احتفظ بهذا الرقم للتواصل معنا بخصوص طلبك</div>
        </div>

        <div className="card divide-y divide-slate-100">
          <Row k="الاسم" v={order.customer_name} />
          <Row k="العرض" v={order.offer_name} />
          <div className="p-4">
            <div className="mb-2 text-sm text-slate-500">المقاسات والألوان</div>
            {order.items.map((it, i) => (
              <div key={i} className="flex justify-between py-0.5 font-semibold">
                <span>القميص {i + 1}</span>
                <span>{COLORS[it.color]?.label} / {it.size}</span>
              </div>
            ))}
          </div>
          <Row k="الوجهة" v={`${order.wilaya_name} - ${order.municipality_name}`} />
          <Row k={`التوصيل (${DELIVERY_TYPE_LABEL[order.delivery_type]})`} v={formatDZD(order.delivery_price)} />
          <Row k="سعر المنتج" v={formatDZD(order.product_total)} />
          <div className="flex items-center justify-between bg-royal-50 p-4">
            <span className="text-lg font-extrabold">المبلغ الإجمالي</span>
            <span className="text-2xl font-black text-royal-700">{formatDZD(order.final_total)}</span>
          </div>
        </div>

        {wa && (
          <div className="card space-y-3 border-green-200 p-5 text-center">
            <p className="font-semibold text-slate-700">لأي استفسار عن طلبيتك، راسلنا مباشرة. الرسالة جاهزة وما عليك إلا الضغط على «إرسال».</p>
            <WhatsAppButton number={wa} label="تواصل معنا عبر WhatsApp" message={buildOrderWhatsAppMessage(order)} className="w-full !py-4 text-lg" />
          </div>
        )}

        <div className="text-center">
          <Link href="/" className="text-royal-700 underline underline-offset-4">العودة إلى المتجر</Link>
        </div>
      </div>
    </main>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start justify-between gap-4 p-4">
      <span className="text-slate-500">{k}</span>
      <span className="text-left font-bold">{v}</span>
    </div>
  );
}
