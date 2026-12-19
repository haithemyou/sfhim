import { WhatsAppIcon } from "./icons";
import { whatsappUrl } from "@/lib/whatsapp";

interface Props {
  number: string;
  label: string;
  message?: string;
  className?: string;
}

/** Opens a chat with a PRE-FILLED message. The customer must press Send themselves. */
export default function WhatsAppButton({ number, label, message, className = "" }: Props) {
  if (!number) return null;
  return (
    <a href={whatsappUrl(number, message)} target="_blank" rel="noopener noreferrer" className={`btn-wa ${className}`}>
      <WhatsAppIcon width={22} height={22} />
      {label}
    </a>
  );
}
