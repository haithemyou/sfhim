import type { Metadata } from "next";
import MetaPixel from "@/components/MetaPixel";
import ThankYou from "@/components/ThankYou";
import { getStorefrontData } from "@/lib/data";

export const revalidate = 60;
export const metadata: Metadata = { title: "شكراً على طلبكم!", robots: { index: false, follow: false } };

export default async function ThankYouPage() {
  const { settings } = await getStorefrontData();
  // PageView only. Lead was fired when the order was saved; Purchase is sent by the server
  // when the business confirms the sale — never merely because this page was opened.
  return (
    <>
      <MetaPixel pixelId={settings.meta_pixel_id} />
      <ThankYou storeName={settings.store_name} fallbackWhatsapp={settings.whatsapp_number} />
    </>
  );
}
