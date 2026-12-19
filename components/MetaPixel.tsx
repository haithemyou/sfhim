"use client";

import Script from "next/script";

interface Props {
  pixelId: string;
  /** Fire ViewContent together with PageView (product page only). */
  viewContent?: { id: string; name: string; value: number };
}

/** Loads the Meta Pixel (PageView, and ViewContent on the product page). Renders nothing without a valid ID. */
export default function MetaPixel({ pixelId, viewContent }: Props) {
  if (!/^\d{5,20}$/.test(pixelId)) return null; // also guarantees the ID is safe to inline
  const vc = viewContent
    ? `fbq('track','ViewContent',${JSON.stringify({
        content_ids: [viewContent.id], content_name: viewContent.name,
        content_type: "product", value: viewContent.value, currency: "DZD",
      }).replace(/</g, "\\u003c")});`
    : "";
  return (
    <Script id="meta-pixel" strategy="afterInteractive">
      {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixelId}');fbq('track','PageView');${vc}`}
    </Script>
  );
}
