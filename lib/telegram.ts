import "server-only";
import { COLORS, DELIVERY_TYPE_LABEL } from "./constants";
import { formatDZD } from "./format";
import type { OrderSummaryDTO } from "./types";

export const telegramTokenConfigured = () => !!process.env.TELEGRAM_BOT_TOKEN;

export const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function api<T>(method: string, body?: Record<string, unknown>): Promise<{ ok: boolean; result?: T; description?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, description: "TELEGRAM_BOT_TOKEN غير مضاف في متغيرات البيئة." };
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10_000),
    });
    return (await res.json()) as { ok: boolean; result?: T; description?: string };
  } catch (e) {
    return { ok: false, description: (e as Error).message };
  }
}

export async function sendTelegramMessage(chatId: string, html: string): Promise<{ ok: boolean; error?: string }> {
  const r = await api("sendMessage", { chat_id: chatId, text: html, parse_mode: "HTML", disable_web_page_preview: true });
  return r.ok ? { ok: true } : { ok: false, error: r.description ?? "فشل إرسال الرسالة" };
}

/** Finds the chat that most recently wrote to the bot (the owner presses /start once). */
export async function detectChatId(): Promise<{ chatId?: string; name?: string; error?: string }> {
  const r = await api<{ message?: { chat: { id: number; first_name?: string; title?: string } } }[]>("getUpdates", { limit: 20 });
  if (!r.ok) return { error: r.description };
  const msgs = (r.result ?? []).filter((u) => u.message).map((u) => u.message!.chat);
  const chat = msgs[msgs.length - 1];
  if (!chat) return { error: "لم يصل أي رسالة للبوت بعد. افتح البوت في تيليغرام واضغط Start أو أرسل له أي رسالة، ثم أعد المحاولة." };
  return { chatId: String(chat.id), name: chat.first_name ?? chat.title };
}

export function formatNewOrderMessage(o: OrderSummaryDTO, adminUrl: string): string {
  const items = o.items.map((it, i) => `   • قميص ${i + 1}: ${COLORS[it.color]?.label ?? it.color} / ${it.size}`).join("\n");
  return [
    `🛒 <b>طلب جديد</b> <code>${escapeHtml(o.order_number)}</code>`,
    "",
    `👤 ${escapeHtml(o.customer_name)}`,
    `📞 <code>${escapeHtml(o.customer_phone)}</code>`,
    `📍 ${escapeHtml(o.wilaya_name)} - ${escapeHtml(o.municipality_name)} (${DELIVERY_TYPE_LABEL[o.delivery_type]})`,
    "",
    `🧾 ${escapeHtml(o.offer_name)}`,
    items,
    "",
    `💰 المنتج ${formatDZD(o.product_total)} + التوصيل ${formatDZD(o.delivery_price)} = <b>${formatDZD(o.final_total)}</b>`,
    "",
    `<a href="${escapeHtml(adminUrl)}">فتح الطلب في لوحة الإدارة</a>`,
  ].join("\n");
}
