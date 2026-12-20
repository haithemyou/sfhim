import { createHash } from "node:crypto";
import { after, NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseServiceEnv, supabaseSecretKey } from "@/lib/supabase/env";
import { orderSchema } from "@/lib/validation";
import { rateLimit } from "@/lib/rate-limit";
import { getMetaConfig, notifyNewOrder, syncOrderToSheets } from "@/lib/order-sync";
import { sendMetaEvent } from "@/lib/meta";
import type { OrderSummaryDTO } from "@/lib/types";

export const runtime = "nodejs";

const ERRORS: Record<string, { status: number; message: string }> = {
  rate_limited: { status: 429, message: "لقد أرسلت عدة طلبات خلال وقت قصير. يرجى المحاولة لاحقاً أو التواصل معنا عبر واتساب." },
  invalid_input: { status: 400, message: "بعض البيانات غير صحيحة، يرجى مراجعة النموذج." },
  invalid_offer: { status: 400, message: "هذا العرض لم يعد متوفراً، يرجى تحديث الصفحة واختيار عرض آخر." },
  invalid_variant: { status: 400, message: "يرجى مراجعة اللون والمقاس المختارين لكل قميص." },
  invalid_wilaya: { status: 400, message: "الولاية المختارة غير صحيحة." },
  delivery_unavailable: { status: 400, message: "عذراً، التوصيل بهذه الطريقة غير متوفر حالياً في ولايتك." },
  invalid_commune: { status: 400, message: "البلدية المختارة لا تنتمي إلى الولاية، يرجى إعادة الاختيار." },
};

function clientIp(req: NextRequest): string {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

export async function POST(req: NextRequest) {
  // Same-origin only (blocks cross-site form posts and casual scripted abuse).
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }
  if (!hasSupabaseServiceEnv()) {
    return NextResponse.json({ ok: false, error: "المتجر غير مهيأ بعد، يرجى المحاولة لاحقاً." }, { status: 503 });
  }

  const ip = clientIp(req);
  if (!rateLimit(`orders:${ip}`, 6, 60_000)) {
    return NextResponse.json({ ok: false, error: ERRORS.rate_limited.message }, { status: 429 });
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "طلب غير صالح" }, { status: 400 });
  }
  const parsed = orderSchema.safeParse(json);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json({ ok: false, error: first?.message || ERRORS.invalid_input.message }, { status: 400 });
  }
  const p = parsed.data;
  const ipHash = createHash("sha256").update(`${ip}:${supabaseSecretKey()}`).digest("hex").slice(0, 32);

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("create_order", {
    p_client_token: p.clientToken,
    p_name: p.name,
    p_phone: p.phone,
    p_wilaya_code: p.wilayaCode,
    p_commune: p.municipality,
    p_delivery_type: p.deliveryType,
    p_offer_id: p.offerId,
    p_items: p.items,
    p_ip_hash: ipHash,
  });

  if (error || !data) {
    const mapped = ERRORS[error?.message ?? ""];
    if (!mapped) console.error("[orders] create_order failed:", error);
    return NextResponse.json(
      { ok: false, error: mapped?.message ?? "تعذّر حفظ الطلب، يرجى المحاولة مرة أخرى." },
      { status: mapped?.status ?? 500 },
    );
  }

  const order = data as OrderSummaryDTO;

  // Order is saved. Side effects run after the response and can never lose the order.
  if (!order.duplicate) {
    const cookies = req.cookies;
    const ua = req.headers.get("user-agent") ?? undefined;
    const sourceUrl = req.headers.get("referer") ?? undefined;
    after(async () => {
      await Promise.allSettled([syncOrderToSheets(order.id), notifyNewOrder(order, req.nextUrl.origin)]);
      try {
        const meta = await getMetaConfig(admin);
        if (!meta.capiEnabled) return;
        const sent = await sendMetaEvent({
          eventName: "Lead", eventId: order.id, pixelId: meta.pixelId, testEventCode: meta.testEventCode,
          order: { final_total: order.final_total, quantity: order.quantity, customer_phone: order.customer_phone, order_number: order.order_number },
          clientIp: ip === "unknown" ? undefined : ip, userAgent: ua, sourceUrl,
          fbp: cookies.get("_fbp")?.value, fbc: cookies.get("_fbc")?.value,
        });
        if (sent.ok) await admin.from("orders").update({ meta_lead_sent_at: new Date().toISOString() }).eq("id", order.id);
      } catch (e) {
        console.error("[orders] lead event failed", (e as Error).message);
      }
    });
  }

  return NextResponse.json({ ok: true, order });
}
