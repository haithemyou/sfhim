import { COLORS, DELIVERY_TYPE_LABEL } from "@/lib/constants";
import { formatDZD } from "@/lib/format";
import type { ColorId, DeliveryType, Offer, SizeId } from "@/lib/types";

interface Props {
  productName: string;
  offer: Offer;
  items: { color: ColorId | ""; size: SizeId | "" }[];
  wilayaName?: string;
  municipality?: string;
  deliveryType: DeliveryType | null;
  deliveryPrice: number | null;
  productTotal: number;
  finalTotal: number;
}

export default function OrderSummary(p: Props) {
  return (
    <div className="overflow-hidden rounded-2xl border-2 border-royal-700/20 bg-royal-50/60">
      <div className="bg-royal-700 px-4 py-2.5 text-base font-extrabold text-white">ملخص الطلب</div>
      <dl className="space-y-2 p-4 text-[15px]">
        <Row k="المنتج" v={p.productName} />
        <Row k="العرض" v={`${p.offer.name} (${p.offer.quantity} ${p.offer.quantity === 1 ? "قميص" : "قمصان"})`} />
        <div className="rounded-xl bg-white p-3 ring-1 ring-slate-200">
          {p.items.map((it, i) => (
            <div key={i} className="flex items-center justify-between py-1 text-sm">
              <span className="font-semibold">القميص {i + 1}</span>
              <span className="flex items-center gap-2">
                {it.color ? (
                  <>
                    <span className="h-3.5 w-3.5 rounded-full border border-slate-300" style={{ background: COLORS[it.color].hex }} />
                    {COLORS[it.color].label}
                  </>
                ) : (
                  <span className="text-slate-400">اللون؟</span>
                )}
                <span className="text-slate-300">|</span>
                {it.size ? <b>{it.size}</b> : <span className="text-slate-400">المقاس؟</span>}
              </span>
            </div>
          ))}
        </div>
        {p.wilayaName && <Row k="الوجهة" v={`${p.wilayaName}${p.municipality ? ` - ${p.municipality}` : ""}`} />}
        <Row k="سعر المنتج" v={formatDZD(p.productTotal)} />
        <Row
          k={`التوصيل${p.deliveryType ? ` (${DELIVERY_TYPE_LABEL[p.deliveryType]})` : ""}`}
          v={p.deliveryPrice === null ? "يُحسب بعد اختيار الولاية" : formatDZD(p.deliveryPrice)}
        />
        <div className="flex items-center justify-between border-t-2 border-dashed border-royal-700/25 pt-3 text-lg">
          <dt className="font-extrabold">المبلغ الإجمالي</dt>
          <dd className="text-2xl font-black text-royal-700">{formatDZD(p.finalTotal)}</dd>
        </div>
      </dl>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="text-slate-600">{k}</dt>
      <dd className="text-left font-bold">{v}</dd>
    </div>
  );
}
