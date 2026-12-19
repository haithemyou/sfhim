import type { Metadata, Viewport } from "next";
import "./globals.css";

const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "قميص التنحيف للرجال Slim'N Lift | Slim For Him",
  description: "قميص التنحيف للرجال Slim'N Lift — مظهر أنحف وقوام أكثر شداً. اطلب الآن بسهولة مع التوصيل إلى ولايتك.",
  icons: { icon: "/brand/logo.jpg" },
  openGraph: {
    title: "قميص التنحيف للرجال Slim'N Lift",
    description: "اطلب الآن بسهولة مع التوصيل إلى ولايتك.",
    images: ["/product/shirt-main.jpg"],
    locale: "ar_DZ",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#1a3a9f",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
