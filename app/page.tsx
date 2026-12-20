import Header from "@/components/Header";
import ProductGallery from "@/components/ProductGallery";
import OrderForm from "@/components/OrderForm";
import SizeGuide from "@/components/SizeGuide";
import FAQ from "@/components/FAQ";
import Footer from "@/components/Footer";
import StickyOrderBar from "@/components/StickyOrderBar";
import MetaPixel from "@/components/MetaPixel";
import VisitTracker from "@/components/VisitTracker";
import WhatsAppButton from "@/components/WhatsAppButton";
import { CheckIcon, FormIcon, ShirtIcon, TargetIcon, TruckIcon } from "@/components/icons";
import { getStorefrontData } from "@/lib/data";
import { formatDZD } from "@/lib/format";

// Re-generate at most once a minute; admin edits also trigger an immediate revalidation.
export const revalidate = 60;

export default async function Home() {
  const { product, offers, delivery, settings, source } = await getStorefrontData();

  if (!product || offers.length === 0) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-3xl font-black">{settings.store_name}</h1>
        <p className="text-lg text-slate-600">المنتج غير متوفر حالياً. يرجى العودة لاحقاً.</p>
        <WhatsAppButton number={settings.whatsapp_number} label="تواصل معنا عبر WhatsApp" />
      </main>
    );
  }

  const cheapest = Math.min(...offers.map((o) => o.price));
  const featured = offers.find((o) => o.is_featured);
  const sizeText = product.sizes.length > 1 ? `${product.sizes[0]} – ${product.sizes[product.sizes.length - 1]}` : product.sizes[0];

  const benefits = [
    { icon: <TargetIcon />, title: "شدّ منطقة البطن والخصر", text: "تصميم مشدود بألواح دعم يمنح جسمك قواماً أكثر شداً." },
    { icon: <ShirtIcon />, title: "مظهر أنحف", text: "قصّة ملتصقة بالجسم تمنحك مظهراً أنحف وأكثر ثقة." },
    { icon: <CheckIcon />, title: "لونان ومقاسات متعددة", text: `المقاسات ${sizeText} متوفرة باللونين الأبيض والأسود.` },
    { icon: <FormIcon />, title: "طلب بسيط وسريع", text: "بدون إنشاء حساب وبدون كتابة العنوان الكامل." },
  ];

  return (
    <>
      <VisitTracker />
      <MetaPixel pixelId={settings.meta_pixel_id} viewContent={{ id: product.id, name: product.name, value: cheapest }} />
      <Header storeName={settings.store_name} />

      <main id="top">
        {/* Hero */}
        <section className="bg-gradient-to-b from-royal-50 to-white">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 md:grid-cols-2 md:py-14">
            <div className="fade-up order-2 space-y-5 md:order-1">
              <span className="inline-block rounded-full bg-royal-700 px-4 py-1.5 text-sm font-bold text-white">Slim&apos;N Lift</span>
              <h1 className="text-4xl font-black leading-tight text-navy-900 md:text-5xl">
                {product.name.replace(/\s*Slim.?N Lift/i, "").trim() || product.name}
                <span className="mt-1 block text-royal-700">مظهر أنحف… وقوام مشدود</span>
              </h1>
              <p className="max-w-xl text-lg leading-8 text-slate-700">{product.description}</p>

              <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
                <div>
                  <div className="text-sm font-semibold text-slate-500">ابتداءً من</div>
                  <div className="text-4xl font-black text-royal-700">{formatDZD(cheapest)}</div>
                </div>
                {featured && (
                  <div className="rounded-2xl border-2 border-sun-500 bg-sun-100 px-4 py-2">
                    <div className="text-sm font-extrabold text-navy-900">{featured.badge_text ?? "عرض خاص"}</div>
                    <div className="font-black">
                      {featured.name} بـ {formatDZD(featured.price)}
                      {featured.reference_price ? <span className="mr-2 text-sm font-semibold text-slate-500 line-through">{formatDZD(featured.reference_price)}</span> : null}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-3">
                <a href="#order" className="btn-sun !px-8 !py-4 text-xl">اطلب الآن</a>
                <WhatsAppButton number={settings.whatsapp_number} label="اسألنا عبر WhatsApp" className="!py-4" />
              </div>

              <ul className="grid gap-2 pt-2 text-sm font-semibold text-slate-700 sm:grid-cols-2">
                <li className="flex items-center gap-2"><TruckIcon className="text-royal-700" width={20} height={20} /> التوصيل للمنزل أو للمكتب</li>
                <li className="flex items-center gap-2"><CheckIcon className="text-green-600" width={20} height={20} /> اطلب بدون إنشاء حساب</li>
              </ul>
            </div>

            <div className="order-1 md:order-2">
              <ProductGallery images={product.images} alt={product.name} />
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="mx-auto max-w-6xl px-4 py-12">
          <h2 className="text-center text-3xl font-black">لماذا تختار Slim&apos;N Lift</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {benefits.map((b) => (
              <div key={b.title} className="card p-5">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-royal-700 text-white">{b.icon}</div>
                <h3 className="text-lg font-extrabold">{b.title}</h3>
                <p className="mt-1 leading-7 text-slate-600">{b.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Order */}
        <section id="order" className="bg-slate-50 py-12">
          <div className="mx-auto max-w-3xl px-4">
            <div className="mb-8 text-center">
              <h2 className="text-3xl font-black">اطلب الآن</h2>
              <p className="mt-2 text-slate-600">أكمل الخطوات التالية وسنتواصل معك لتأكيد طلبك</p>
            </div>
            <div className="card p-4 sm:p-8">
              <OrderForm
                product={product}
                offers={offers}
                delivery={delivery}
                whatsapp={settings.whatsapp_number}
                databaseConnected={source === "database"}
              />
            </div>
          </div>
        </section>

        <SizeGuide sizes={product.sizes} />
        <FAQ />
      </main>

      <Footer settings={settings} />
      <StickyOrderBar fromPrice={cheapest} />
    </>
  );
}
