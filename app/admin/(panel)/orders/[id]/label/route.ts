import { getAdmin } from "@/lib/auth";
import { EcotrackError, getLabel } from "@/lib/ecotrack";
import { getShippingConfig, shippingReady } from "@/lib/shipping-config";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await getAdmin();
  if (!admin) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Bad request", { status: 400 });
  const cfg = await getShippingConfig(admin.supabase);
  if (!shippingReady(cfg)) return new Response("Shipping not configured", { status: 400 });
  const { data } = await admin.supabase.from("orders").select("tracking_number,order_number").eq("id", id).maybeSingle();
  if (!data?.tracking_number) return new Response("No tracking number", { status: 404 });
  try {
    const pdf = await getLabel(cfg.baseUrl!, data.tracking_number);
    return new Response(pdf, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="label-${data.tracking_number}.pdf"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return new Response(e instanceof EcotrackError ? e.message : "Error", { status: 502 });
  }
}
