"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import wilayas from "@/data/wilayas.json";
import { DELIVERY_TYPE_LABEL } from "@/lib/constants";
import { formatDZD } from "@/lib/format";
import { uuid } from "@/lib/arabic";
import { trackPixel } from "@/lib/meta-client";
import { computeTotals, deliveryPriceFor, isWilayaAvailable } from "@/lib/pricing";
import { MSG, cleanName, isValidName, isValidPhone, normalizePhone } from "@/lib/validation";
import type { DeliveryRow, DeliveryType, Offer, OrderSummaryDTO, Product } from "@/lib/types";
import OfferCards from "./OfferCards";
import ProductVariants, { type VariantChoice } from "./ProductVariants";
import SearchSelect, { type SelectOption } from "./SearchSelect";
import OrderSummary from "./OrderSummary";

interface Props {
  product: Product;
  offers: Offer[];
  delivery: DeliveryRow[];
  whatsapp: string;
  databaseConnected: boolean;
}

export const LAST_ORDER_KEY = "slim:lastOrder";

export default function OrderForm({ product, offers, delivery, whatsapp, databaseConnected }: Props) {
  const router = useRouter();
  const deliveryByCode = useMemo(() => new Map(delivery.map((d) => [d.wilaya_code, d])), [delivery]);

  const [offerId, setOfferId] = useState<number>(() => (offers.find((o) => o.is_featured) ?? offers[0])?.id ?? 0);
  const offer = offers.find((o) => o.id === offerId) ?? offers[0];

  const blank = (): VariantChoice => ({ color: product.colors[0] ?? "", size: "" });
  const [items, setItems] = useState<VariantChoice[]>(() => Array.from({ length: offer?.quantity ?? 1 }, blank));

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [wilayaCode, setWilayaCode] = useState<number | null>(null);
  const [municipality, setMunicipality] = useState("");
  const [communes, setCommunes] = useState<string[]>([]);
  const [loadingCommunes, setLoadingCommunes] = useState(false);
  const [communesError, setCommunesError] = useState(false);
  const [deliveryType, setDeliveryType] = useState<DeliveryType | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const token = useRef<string>("");
  const communeCache = useRef(new Map<number, string[]>());

  useEffect(() => { token.current = uuid(); }, []);

  // ---- derived -----------------------------------------------------------
  const wilayaRow = wilayaCode ? deliveryByCode.get(wilayaCode) : undefined;
  const dPrice = wilayaCode && deliveryType ? deliveryPriceFor(wilayaRow, deliveryType) : null;
  const totals = computeTotals(offer?.price ?? 0, dPrice);

  const wilayaOptions: SelectOption[] = useMemo(
    () =>
      wilayas.map((w) => {
        const row = deliveryByCode.get(w.code);
        const ok = isWilayaAvailable(row);
        return { value: String(w.code), label: `${w.code} - ${w.name_ar}`, disabled: !ok, hint: ok ? undefined : "غير متوفر" };
      }),
    [deliveryByCode],
  );
  const communeOptions: SelectOption[] = useMemo(() => communes.map((c) => ({ value: c, label: c })), [communes]);

  // ---- tracking helpers -------------------------------------------------
  const pixelBase = { content_ids: [product.id], content_type: "product", currency: "DZD" };
  const startedCheckout = () =>
    trackPixel("InitiateCheckout", { ...pixelBase, value: offer.price, num_items: offer.quantity }, { once: "ic" });

  // ---- handlers ---------------------------------------------------------
  function selectOffer(o: Offer) {
    setOfferId(o.id);
    setItems((prev) => Array.from({ length: o.quantity }, (_, i) => prev[i] ?? blank()));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !/^(color|size)\d+$/.test(k))));
    trackPixel("AddToCart", { ...pixelBase, value: o.price, num_items: o.quantity }, { once: `atc-${o.id}` });
  }

  function changeItem(i: number, patch: Partial<VariantChoice>) {
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
    setErrors((e) => { const n = { ...e }; delete n[`color${i}`]; delete n[`size${i}`]; return n; });
    startedCheckout();
  }

  async function selectWilaya(v: string) {
    const code = Number(v);
    setWilayaCode(code);
    setMunicipality("");
    setCommunes([]);
    setCommunesError(false);
    setErrors((e) => { const n = { ...e }; delete n.wilaya; delete n.municipality; delete n.deliveryType; return n; });
    const row = deliveryByCode.get(code);
    setDeliveryType(deliveryPriceFor(row, "home") !== null ? "home" : deliveryPriceFor(row, "office") !== null ? "office" : null);
    startedCheckout();

    const cached = communeCache.current.get(code);
    if (cached) { setCommunes(cached); return; }
    setLoadingCommunes(true);
    try {
      const res = await fetch(`/data/communes/${String(code).padStart(2, "0")}.json`);
      if (!res.ok) throw new Error("load failed");
      const list = (await res.json()) as string[];
      communeCache.current.set(code, list);
      setCommunes((cur) => (cur.length === 0 ? list : cur)); // ignore if user already switched wilaya
    } catch {
      setCommunesError(true);
    } finally {
      setLoadingCommunes(false);
    }
  }

  function validate() {
    const e: Record<string, string> = {};
    if (!isValidName(name)) e.name = MSG.name;
    if (!isValidPhone(phone)) e.phone = MSG.phone;
    if (!wilayaCode) e.wilaya = MSG.wilaya;
    else if (!isWilayaAvailable(wilayaRow)) e.wilaya = MSG.wilayaUnavailable;
    if (!municipality) e.municipality = MSG.municipality;
    if (wilayaCode && isWilayaAvailable(wilayaRow)) {
      if (!deliveryType) e.deliveryType = MSG.deliveryType;
      else if (dPrice === null) e.deliveryType = MSG.deliveryTypeUnavailable;
    }
    items.forEach((it, i) => {
      if (!it.color) e[`color${i}`] = MSG.color(i + 1);
      if (!it.size) e[`size${i}`] = MSG.size(i + 1);
    });
    return e;
  }

  async function onSubmit(ev: React.FormEvent<HTMLFormElement>) {
    ev.preventDefault();
    if (submitting) return;
    const hp = (ev.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "";
    const errs = validate();
    setErrors(errs);
    setServerError(null);
    if (Object.keys(errs).length) {
      requestAnimationFrame(() =>
        document.querySelector('[data-error="true"]')?.scrollIntoView({ behavior: "smooth", block: "center" }),
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientToken: token.current,
          name: cleanName(name),
          phone: normalizePhone(phone),
          wilayaCode,
          municipality,
          deliveryType,
          offerId: offer.id,
          items: items.map((i) => ({ color: i.color, size: i.size })),
          website: hp,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok: boolean; order?: OrderSummaryDTO; error?: string } | null;
      if (!res.ok || !data?.ok || !data.order) throw new Error(data?.error || "تعذّر إرسال الطلب، يرجى المحاولة مرة أخرى.");

      sessionStorage.setItem(LAST_ORDER_KEY, JSON.stringify({ order: data.order, whatsapp }));
      // Lead = a valid order was actually saved. eventID matches the server-side event (deduplication).
      trackPixel("Lead", { ...pixelBase, value: data.order.final_total, num_items: data.order.quantity }, { once: `lead-${data.order.id}`, eventID: data.order.id });
      router.push("/thank-you");
    } catch (err) {
      setServerError((err as Error).message);
      setSubmitting(false);
      document.getElementById("order-submit")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  if (!offer) return null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8" onFocusCapture={startedCheckout}>
      {!databaseConnected && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm font-semibold text-amber-900">
          وضع المعاينة: لم يتم ربط قاعدة البيانات (Supabase) بعد، لذلك لا يمكن إرسال الطلبات.
        </div>
      )}

      <section aria-labelledby="s-offer">
        <h3 id="s-offer" className="mb-3 text-xl font-extrabold">١. اختر عرضك</h3>
        <OfferCards offers={offers} selectedId={offer.id} onSelect={selectOffer} />
      </section>

      <section aria-labelledby="s-variants">
        <h3 id="s-variants" className="mb-3 text-xl font-extrabold">٢. اختر اللون والمقاس</h3>
        <ProductVariants items={items} colors={product.colors} sizes={product.sizes} errors={errors} onChange={changeItem} />
      </section>

      <section aria-labelledby="s-info" className="space-y-4">
        <h3 id="s-info" className="text-xl font-extrabold">٣. معلومات التوصيل</h3>

        <div data-error={errors.name ? "true" : undefined}>
          <label htmlFor="f-name" className="mb-1.5 block text-sm font-bold text-navy-800">الاسم الكامل</label>
          <input id="f-name" name="name" autoComplete="name" value={name} placeholder="مثال: محمد أمين"
            onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: "" })); }}
            className={`field ${errors.name ? "field-error" : ""}`} />
          {errors.name && <p className="mt-1.5 text-sm font-semibold text-red-600" role="alert">{errors.name}</p>}
        </div>

        <div data-error={errors.phone ? "true" : undefined}>
          <label htmlFor="f-phone" className="mb-1.5 block text-sm font-bold text-navy-800">رقم الهاتف</label>
          <input id="f-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" value={phone}
            placeholder="05 XX XX XX XX"
            onChange={(e) => { setPhone(e.target.value); setErrors((x) => ({ ...x, phone: "" })); }}
            className={`field text-right ${errors.phone ? "field-error" : ""}`} />
          {errors.phone && <p className="mt-1.5 text-sm font-semibold text-red-600" role="alert">{errors.phone}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <SearchSelect label="الولاية" options={wilayaOptions} value={wilayaCode ? String(wilayaCode) : ""}
            onChange={selectWilaya} placeholder="ابحث أو اختر الولاية" error={errors.wilaya} />
          <SearchSelect label="البلدية" options={communeOptions} value={municipality}
            onChange={(v) => { setMunicipality(v); setErrors((x) => ({ ...x, municipality: "" })); }}
            placeholder={wilayaCode ? "ابحث أو اختر البلدية" : "اختر الولاية أولاً"}
            disabled={!wilayaCode} loading={loadingCommunes} error={errors.municipality}
            emptyText="لا توجد بلدية بهذا الاسم" />
        </div>
        {communesError && (
          <p className="text-sm font-semibold text-red-600" role="alert">
            تعذّر تحميل البلديات. تحقق من الاتصال ثم اختر الولاية مرة أخرى.
          </p>
        )}

        {wilayaCode && isWilayaAvailable(wilayaRow) && (
          <div data-error={errors.deliveryType ? "true" : undefined}>
            <div className="mb-1.5 text-sm font-bold text-navy-800">طريقة التوصيل</div>
            <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="طريقة التوصيل">
              {(["home", "office"] as const).map((t) => {
                const price = deliveryPriceFor(wilayaRow, t);
                const ok = price !== null;
                const on = deliveryType === t;
                return (
                  <button key={t} type="button" role="radio" aria-checked={on} disabled={!ok}
                    onClick={() => { setDeliveryType(t); setErrors((x) => ({ ...x, deliveryType: "" })); }}
                    className={`rounded-xl border-2 p-3 text-right transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      on ? "border-royal-700 bg-royal-50" : "border-slate-200 hover:border-royal-300"}`}>
                    <div className="font-extrabold">{DELIVERY_TYPE_LABEL[t]}</div>
                    <div className={`text-sm ${ok ? "font-bold text-royal-700" : "text-slate-500"}`}>
                      {ok ? formatDZD(price) : "غير متوفر في ولايتك"}
                    </div>
                  </button>
                );
              })}
            </div>
            {errors.deliveryType && <p className="mt-1.5 text-sm font-semibold text-red-600" role="alert">{errors.deliveryType}</p>}
          </div>
        )}

        {/* Honeypot: invisible to people, tempting to bots. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>Website<input name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
        </div>
      </section>

      <section aria-labelledby="s-summary" className="space-y-4">
        <h3 id="s-summary" className="text-xl font-extrabold">٤. راجع طلبك</h3>
        <OrderSummary
          productName={product.name} offer={offer} items={items}
          wilayaName={wilayaRow?.wilaya_name} municipality={municipality}
          deliveryType={deliveryType} deliveryPrice={wilayaCode ? dPrice : null}
          productTotal={totals.product} finalTotal={totals.final}
        />

        {serverError && (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm font-bold text-red-700">{serverError}</div>
        )}

        <button id="order-submit" type="submit" disabled={submitting} className="btn-sun w-full !py-4 text-xl">
          {submitting ? "جارٍ إرسال الطلب..." : "تأكيد الطلب"}
        </button>
        <p className="text-center text-xs text-slate-500">بالضغط على «تأكيد الطلب» فإنك توافق على التواصل معك هاتفياً لتأكيد الطلب. لا حاجة لإنشاء حساب.</p>
      </section>
    </form>
  );
}
