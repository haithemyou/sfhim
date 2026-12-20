import "server-only";
import { createHash } from "node:crypto";

const GRAPH_VERSION = "v21.0";

const sha256 = (s: string) => createHash("sha256").update(s.trim().toLowerCase()).digest("hex");

export const metaServerConfigured = () => !!process.env.META_ACCESS_TOKEN;

interface MetaEventInput {
  eventName: "Lead" | "Purchase";
  /** Must equal the browser event's eventID so Meta de-duplicates the two. */
  eventId: string;
  pixelId: string;
  order: { final_total: number; quantity: number; customer_phone: string; order_number: string };
  clientIp?: string;
  userAgent?: string;
  sourceUrl?: string;
  fbp?: string;
  fbc?: string;
  /** Events Manager "Test events" code (settings); falls back to META_TEST_EVENT_CODE. */
  testEventCode?: string;
}

/**
 * Meta Conversions API. Sends only a SHA-256 hash of the phone number (international
 * format) plus technical matching fields — never the name, address or order contents.
 * Returns ok=true when Meta accepted the event. No-op when META_ACCESS_TOKEN is not set.
 */
export async function sendMetaEvent(i: MetaEventInput): Promise<{ ok: boolean; error?: string }> {
  const token = process.env.META_ACCESS_TOKEN;
  if (!token) return { ok: false, error: "META_ACCESS_TOKEN غير مضاف في متغيرات البيئة." };
  if (!i.pixelId) return { ok: false, error: "معرّف Pixel غير محدد." };
  const phoneIntl = "213" + i.order.customer_phone.replace(/^0/, "");
  const body: Record<string, unknown> = {
    data: [
      {
        event_name: i.eventName,
        event_time: Math.floor(Date.now() / 1000),
        event_id: i.eventId,
        action_source: i.sourceUrl ? "website" : "other",
        ...(i.sourceUrl ? { event_source_url: i.sourceUrl } : {}),
        user_data: {
          ph: [sha256(phoneIntl)],
          country: [sha256("dz")],
          ...(i.clientIp ? { client_ip_address: i.clientIp } : {}),
          ...(i.userAgent ? { client_user_agent: i.userAgent } : {}),
          ...(i.fbp ? { fbp: i.fbp } : {}),
          ...(i.fbc ? { fbc: i.fbc } : {}),
        },
        custom_data: { currency: "DZD", value: i.order.final_total, num_items: i.order.quantity, content_type: "product" },
      },
    ],
    ...((i.testEventCode || process.env.META_TEST_EVENT_CODE) ? { test_event_code: i.testEventCode || process.env.META_TEST_EVENT_CODE } : {}),
  };
  try {
    const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(i.pixelId)}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const t = (await res.text()).slice(0, 300);
      console.error("[meta] CAPI error", res.status, t);
      return { ok: false, error: `Meta ${res.status}: ${t}` };
    }
    return { ok: true };
  } catch (e) {
    console.error("[meta] CAPI request failed", (e as Error).message);
    return { ok: false, error: (e as Error).message };
  }
}
