import "server-only";

/**
 * Minimal Ecotrack API v1 client (server-only).
 * - Each courier has its own host: https://<company>.ecotrack.dz  (stored in settings)
 * - The API token is a SECRET read from ECOTRACK_API_TOKEN (never stored in the database).
 * - Orders are created first, then validated ("valid/order") to lock them and hand them over.
 * - Couriers accept wilaya codes 1–58 only: the 11 new wilayas (59–69) are sent as their parent wilaya.
 */

/** New wilaya (59–69) → parent wilaya code accepted by couriers. */
export const SHIP_AS: Record<number, number> = { 59: 3, 60: 5, 61: 7, 62: 12, 63: 13, 64: 14, 65: 17, 66: 17, 67: 26, 68: 28, 69: 32 };

export const shipWilayaCode = (code: number): number | null => (code <= 58 ? code : SHIP_AS[code] ?? null);

export class EcotrackError extends Error {}

export const ecotrackTokenConfigured = () => !!process.env.ECOTRACK_API_TOKEN;

export interface EcoCommune {
  nom: string;
  wilaya_id: number;
  code_postal: string | null;
  has_stop_desk: number;
}

/** Only https://*.ecotrack.dz hosts are accepted (prevents the token being sent elsewhere). */
export function normalizeBaseUrl(raw: string): string {
  let u: URL;
  try {
    u = new URL(raw.trim().startsWith("http") ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    throw new EcotrackError("رابط شركة التوصيل غير صالح. مثال: https://your-company.ecotrack.dz");
  }
  if (u.protocol !== "https:" || !/(^|\.)ecotrack\.dz$/i.test(u.hostname)) {
    throw new EcotrackError("الرابط يجب أن يكون من نوع https://اسم-الشركة.ecotrack.dz");
  }
  return `https://${u.hostname.toLowerCase()}`;
}

type Query = Record<string, string | number | undefined | null>;

async function request(base: string, method: "GET" | "POST" | "DELETE", path: string, query: Query = {}, raw = false): Promise<unknown> {
  const token = process.env.ECOTRACK_API_TOKEN;
  if (!token) throw new EcotrackError("ECOTRACK_API_TOKEN غير مضاف في متغيرات البيئة.");
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v));
  const res = await fetch(`${base}/api/v1/${path}${qs.size ? `?${qs}` : ""}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: raw ? "application/pdf, application/json" : "application/json" },
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  }).catch((e: Error) => {
    throw new EcotrackError(`تعذّر الاتصال بشركة التوصيل: ${e.message}`);
  });

  if (raw && res.ok && !(res.headers.get("content-type") ?? "").includes("json")) return res.arrayBuffer();

  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new EcotrackError("التوكن مرفوض (401/403). تأكد من ECOTRACK_API_TOKEN ومن الرابط الصحيح لشركتك.");
    if (res.status === 429) throw new EcotrackError("تجاوزت حد الطلبات (50 في الدقيقة). حاول بعد قليل.");
    const errs = json?.errors && typeof json.errors === "object" ? Object.values(json.errors as Record<string, string[]>).flat().join(" · ") : "";
    throw new EcotrackError(`Ecotrack ${res.status}: ${errs || (json?.message as string) || text.slice(0, 200)}`);
  }
  if (json && json.success === false) {
    const code = json.error;
    const hint = code === 10002 ? " (هذه الولاية غير مفعّلة في حسابك لدى شركة التوصيل)" : code === 10001 ? " (الطلبية تمت مصادقتها ولا يمكن تعديلها)" : "";
    throw new EcotrackError(`${(json.message as string) ?? "فشل الطلب"}${hint}`);
  }
  return json ?? text;
}

export async function validateToken(base: string): Promise<boolean> {
  const token = process.env.ECOTRACK_API_TOKEN ?? "";
  // This endpoint takes the token as a query parameter.
  const res = await fetch(`${base}/api/v1/validate/token?api_token=${encodeURIComponent(token)}`, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15_000), cache: "no-store",
  }).catch((e: Error) => { throw new EcotrackError(`تعذّر الاتصال بشركة التوصيل: ${e.message}`); });
  const j = (await res.json().catch(() => null)) as { success?: boolean; message?: string } | null;
  if (j?.success) return true;
  throw new EcotrackError(`التوكن غير صالح (${j?.message ?? res.status}).`);
}

export async function getCommunes(base: string, wilayaId: number): Promise<EcoCommune[]> {
  const j = await request(base, "GET", "get/communes", { wilaya_id: wilayaId });
  const list = Array.isArray(j) ? j : Object.values((j ?? {}) as Record<string, EcoCommune>);
  return (list as EcoCommune[]).filter((c) => c && typeof c.nom === "string");
}

export interface CreateParams {
  reference: string;
  nom_client: string;
  telephone: string;
  adresse: string;
  commune: string;
  code_wilaya: number;
  montant: number;
  stop_desk: 0 | 1;
  code_postal?: string | null;
  produit?: string;
  remarque?: string;
  boutique?: string;
  weight?: number;
}

/** Creates the parcel (not yet validated). Returns the tracking number. */
export async function createOrder(base: string, p: CreateParams): Promise<string> {
  const j = (await request(base, "POST", "create/order", {
    reference: p.reference, nom_client: p.nom_client, telephone: p.telephone, adresse: p.adresse,
    commune: p.commune, code_wilaya: p.code_wilaya, montant: p.montant, type: 1, stop_desk: p.stop_desk,
    code_postal: p.stop_desk ? p.code_postal : undefined,
    produit: p.produit?.slice(0, 255), remarque: p.remarque?.slice(0, 255), boutique: p.boutique, weight: p.weight,
  })) as { tracking?: string };
  if (!j?.tracking) throw new EcotrackError("لم ترجع شركة التوصيل رقم تتبع.");
  return j.tracking;
}

export async function validateOrder(base: string, tracking: string, askCollection: boolean) {
  await request(base, "POST", "valid/order", { tracking, ask_collection: askCollection ? 1 : undefined });
}

export async function deleteOrder(base: string, tracking: string) {
  await request(base, "DELETE", "delete/order", { tracking });
}

export async function getLabel(base: string, tracking: string): Promise<ArrayBuffer> {
  const r = await request(base, "GET", "get/order/label", { tracking }, true);
  if (r instanceof ArrayBuffer) return r;
  throw new EcotrackError("لم تُرجع شركة التوصيل ملصق الطرد (ربما لم تتم المصادقة على الطلبية بعد).");
}

export interface TrackingEvent { date?: string; time?: string; status?: string; station?: string }

/** Latest courier status for a parcel (or null if it has no events yet). */
export async function getLatestStatus(base: string, tracking: string): Promise<{ status: string | null; station: string | null }> {
  const j = (await request(base, "GET", "get/tracking/info", { tracking })) as { activity?: TrackingEvent[]; currentStation?: string };
  const acts = [...(j?.activity ?? [])].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  const last = acts[acts.length - 1];
  return { status: last?.status ?? null, station: last?.station || j?.currentStation || null };
}

// ---- commune matching ---------------------------------------------------------------

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

function lev(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}

/** Matches our (French) commune name with the courier's list. Exact (accent/case-insensitive) or ranked suggestions. */
export function matchCommune(nameFr: string, list: EcoCommune[]): { exact: EcoCommune | null; suggestions: EcoCommune[] } {
  const n = norm(nameFr);
  if (!n) return { exact: null, suggestions: [] };
  const exact = list.find((c) => norm(c.nom) === n) ?? null;
  if (exact) return { exact, suggestions: [] };
  const scored = list
    .map((c) => ({ c, d: Math.min(lev(norm(c.nom), n), norm(c.nom).includes(n) || n.includes(norm(c.nom)) ? 1 : 99) }))
    .filter((x) => x.d <= Math.max(2, Math.floor(n.length / 4)))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5)
    .map((x) => x.c);
  return { exact: null, suggestions: scored };
}
