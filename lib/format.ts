import { SITE_TIMEZONE } from "./constants";

export function formatDZD(n: number): string {
  return `${Math.round(n).toLocaleString("en-US")} دج`;
}

const dtf = new Intl.DateTimeFormat("ar-DZ-u-nu-latn", {
  timeZone: SITE_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** e.g. 19/12/2026 14:49 (Algiers time, Latin digits). */
export function formatDateTime(iso: string | Date): string {
  const d = typeof iso === "string" ? new Date(iso) : iso;
  const parts = Object.fromEntries(dtf.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatDateTimeSheet(iso: string): string {
  const d = new Date(iso);
  const parts = Object.fromEntries(dtf.formatToParts(d).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`;
}
