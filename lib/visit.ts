/** Pure helpers for visit tracking (unit-tested). */

const BOT = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime|curl|wget|python|axios|go-http/i;
export const isBot = (ua: string | null | undefined) => !ua || BOT.test(ua);

export function deviceFromUA(ua: string): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|android|iphone/i.test(ua)) return "mobile";
  return "desktop";
}

/** Vercel gives the ISO 3166-2 subdivision part; for Algeria that is the wilaya number ("16"). */
export function wilayaFromRegion(country: string | null | undefined, region: string | null | undefined): number | null {
  if (country?.toUpperCase() !== "DZ" || !region || !/^\d{1,2}$/.test(region)) return null;
  const n = parseInt(region, 10);
  return n >= 1 && n <= 69 ? n : null;
}

/** utm_source wins, otherwise the referrer's host (own host ignored). */
export function sourceFrom(utm: string | null | undefined, referrer: string | null | undefined, ownHost: string): string | null {
  const u = (utm ?? "").trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "").slice(0, 40);
  if (u) return u;
  if (!referrer) return null;
  try {
    const h = new URL(referrer).hostname.replace(/^(www|m|l|lm)\./, "");
    if (!h || h === ownHost.replace(/^www\./, "").split(":")[0]) return null;
    return h.slice(0, 60);
  } catch {
    return null;
  }
}
