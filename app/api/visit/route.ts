import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";
import { rateLimit } from "@/lib/rate-limit";
import { deviceFromUA, isBot, sourceFrom, wilayaFromRegion } from "@/lib/visit";

export const runtime = "nodejs";

const body = z.object({
  vid: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  ref: z.string().max(500).optional(),
  utm: z.string().max(60).optional(),
});

/** Records one landing-page view. Stores NO IP address: only visitor id, coarse location, device, source. */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host") ?? "";
  if (origin && new URL(origin).host !== host) return new NextResponse(null, { status: 403 });
  const ua = req.headers.get("user-agent");
  if (isBot(ua) || !hasSupabaseServiceEnv()) return new NextResponse(null, { status: 204 });

  const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] ?? "unknown").trim();
  if (!rateLimit(`visit:${ip}`, 20, 60_000)) return new NextResponse(null, { status: 204 });

  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  const country = req.headers.get("x-vercel-ip-country")?.toUpperCase().slice(0, 2) || null;
  const region = req.headers.get("x-vercel-ip-country-region")?.slice(0, 3) || null;
  let city: string | null = req.headers.get("x-vercel-ip-city");
  if (city) { try { city = decodeURIComponent(city); } catch { /* keep raw */ } city = city.slice(0, 80); }

  const { error } = await createAdminClient().from("visits").insert({
    visitor_id: parsed.data.vid,
    country, region_code: region, city,
    wilaya_code: wilayaFromRegion(country, region),
    device: deviceFromUA(ua!),
    source: sourceFrom(parsed.data.utm, parsed.data.ref, host),
  });
  if (error) console.error("[visit] insert failed", error.message);
  return new NextResponse(null, { status: 204 });
}
