// Ecotrack status codes → Arabic labels (couriers may rename statuses; unknown ones are shown as-is).
export const SHIPPING_STATUS_LABEL: Record<string, string> = {
  order_information_received_by_carrier: "تم استلام المعلومات",
  accepted_by_carrier: "قبلتها شركة التوصيل",
  prete_a_expedier: "جاهزة للشحن",
  dispatched_to_driver: "أُرسلت إلى الموصّل",
  en_livraison: "قيد التوصيل",
  attempt_delivery: "محاولة توصيل",
  suspendu: "معلّقة",
  return_asked: "طُلب الإرجاع",
  return_in_transit: "الإرجاع في الطريق",
  Return_received: "تم استلام المرتجع",
  livred: "تم التوصيل",
  encaissed: "تم تحصيل المبلغ",
  payed: "تم دفع المستحقات",
};

/** Statuses that mean the customer received the parcel (and paid). */
export const DELIVERED_STATUSES = new Set(["livred", "encaissed", "payed"]);

export const shippingStatusLabel = (s: string | null | undefined) => (s ? SHIPPING_STATUS_LABEL[s] ?? s : "—");
