import { NextResponse, type NextRequest } from "next/server";
import { syncPendingOrders } from "@/lib/order-sync";
import { hasSupabaseServiceEnv } from "@/lib/supabase/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Daily safety net: retries Google Sheets syncs that are still pending/failed. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  if (!hasSupabaseServiceEnv()) return NextResponse.json({ ok: false, error: "not configured" }, { status: 503 });
  return NextResponse.json({ ok: true, ...(await syncPendingOrders({ limit: 50 })) });
}
