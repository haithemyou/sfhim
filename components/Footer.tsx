import type { PublicSettings } from "@/lib/types";
import { MailIcon, PhoneIcon, PinIcon } from "./icons";
import WhatsAppButton from "./WhatsAppButton";

export default function Footer({ settings }: { settings: PublicSettings }) {
  const { store_name, contact_phone, contact_email, contact_address, whatsapp_number } = settings;
  return (
    <footer className="bg-navy-900 pb-28 pt-12 text-slate-200 md:pb-12">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 md:grid-cols-2">
        <div>
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo.jpg" alt="" width={48} height={48} loading="lazy" className="h-12 w-12 rounded-full object-cover" />
            <span className="text-2xl font-black text-white">{store_name}</span>
          </div>
          <p className="mt-3 max-w-md text-sm leading-7 text-slate-400">
            قميص التنحيف للرجال Slim&apos;N Lift. اطلب بسهولة، واختر اللون والمقاس لكل قميص، ونوصل إلى ولايتك.
          </p>
        </div>
        <ul className="space-y-3 text-sm">
          {contact_phone && (
            <li className="flex items-center gap-3"><PhoneIcon width={18} height={18} className="text-sun-400" />
              <a href={`tel:${contact_phone}`} dir="ltr" className="hover:text-white">{contact_phone}</a></li>
          )}
          {contact_email && (
            <li className="flex items-center gap-3"><MailIcon width={18} height={18} className="text-sun-400" />
              <a href={`mailto:${contact_email}`} className="hover:text-white">{contact_email}</a></li>
          )}
          {contact_address && (
            <li className="flex items-center gap-3"><PinIcon width={18} height={18} className="text-sun-400" />{contact_address}</li>
          )}
          {whatsapp_number && (
            <li><WhatsAppButton number={whatsapp_number} label="تواصل معنا عبر WhatsApp" className="!px-4 !py-2.5 text-sm" /></li>
          )}
        </ul>
      </div>
      <div className="mx-auto mt-10 max-w-6xl border-t border-white/10 px-4 pt-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {store_name}. جميع الحقوق محفوظة.
      </div>
    </footer>
  );
}
