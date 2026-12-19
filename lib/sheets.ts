import "server-only";
import { JWT } from "google-auth-library";
import { COLORS, STATUS_META } from "./constants";
import { formatDateTimeSheet } from "./format";
import type { OrderRow } from "./types";

const API = "https://sheets.googleapis.com/v4/spreadsheets";

export const SHEET_HEADERS = [
  "Order Number", "Date", "Customer Name", "Phone Number", "Wilaya", "Municipality", "Offer", "Quantity",
  "Shirt 1 Color", "Shirt 1 Size", "Shirt 2 Color", "Shirt 2 Size", "Shirt 3 Color", "Shirt 3 Size",
  "Product Price", "Delivery Price", "Final Total", "Order Status", "Delivery Type",
];
const LAST_COL = "S"; // SHEET_HEADERS.length === 19
const STATUS_COL = "R";

export const sheetsCredentialsConfigured = () =>
  !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && !!process.env.GOOGLE_PRIVATE_KEY;

let cachedAuth: JWT | null = null;
function auth() {
  cachedAuth ??= new JWT({
    email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    // Vercel / .env store the key with literal "\n" sequences.
    key: (process.env.GOOGLE_PRIVATE_KEY ?? "").replace(/\\n/g, "\n").replace(/^"|"$/g, ""),
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });
  return cachedAuth;
}

async function call<T = unknown>(spreadsheetId: string, path: string, init: RequestInit = {}): Promise<T> {
  const { token } = await auth().getAccessToken();
  const res = await fetch(`${API}/${encodeURIComponent(spreadsheetId)}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let hint = "";
    if (res.status === 403) hint = " — share the spreadsheet with the service-account e-mail as Editor";
    if (res.status === 404) hint = " — check GOOGLE_SHEETS_SPREADSHEET_ID";
    throw new Error(`Google Sheets API ${res.status}${hint}: ${text.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/** Writes the header row when the sheet is empty. Safe to call repeatedly. */
export async function ensureHeader(spreadsheetId: string) {
  const r = await call<{ values?: string[][] }>(spreadsheetId, `/values/A1:${LAST_COL}1`);
  if (r.values?.[0]?.length) return;
  await call(spreadsheetId, `/values/A1:${LAST_COL}1?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ values: [SHEET_HEADERS] }),
  });
}

/** 1-based row number of an order in column A, or null. */
export async function findOrderRow(spreadsheetId: string, orderNumber: string): Promise<number | null> {
  const r = await call<{ values?: string[][] }>(spreadsheetId, `/values/A:A`);
  const idx = (r.values ?? []).findIndex((row) => row[0] === orderNumber);
  return idx === -1 ? null : idx + 1;
}

export function orderToRow(o: OrderRow): (string | number)[] {
  const items = [...(o.order_items ?? [])].sort((a, b) => a.item_index - b.item_index);
  const cell = (i: number, k: "color" | "size") => {
    const it = items[i];
    if (!it) return "";
    return k === "color" ? COLORS[it.color]?.label ?? it.color : it.size;
  };
  return [
    o.order_number, formatDateTimeSheet(o.created_at), o.customer_name, o.customer_phone, o.wilaya_name,
    o.municipality_name, o.offer_name, o.quantity,
    cell(0, "color"), cell(0, "size"), cell(1, "color"), cell(1, "size"), cell(2, "color"), cell(2, "size"),
    o.product_total, o.delivery_price, o.final_total, STATUS_META[o.order_status].label,
    o.delivery_type === "home" ? "المنزل" : "المكتب",
  ];
}

/** Appends the order unless a row with the same order number already exists (no duplicates). */
export async function appendOrder(spreadsheetId: string, order: OrderRow): Promise<"appended" | "exists"> {
  if (await findOrderRow(spreadsheetId, order.order_number)) return "exists";
  await call(spreadsheetId, `/values/A1:${LAST_COL}1:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: "POST",
    body: JSON.stringify({ values: [orderToRow(order)] }),
  });
  return "appended";
}

/** Keeps the "Order Status" column in step with the admin dashboard. */
export async function updateStatusCell(spreadsheetId: string, orderNumber: string, statusLabel: string) {
  const row = await findOrderRow(spreadsheetId, orderNumber);
  if (!row) return false;
  await call(spreadsheetId, `/values/${STATUS_COL}${row}?valueInputOption=RAW`, {
    method: "PUT",
    body: JSON.stringify({ values: [[statusLabel]] }),
  });
  return true;
}
