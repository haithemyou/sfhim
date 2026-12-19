import test from "node:test";
import assert from "node:assert/strict";
import { computeTotals, deliveryPriceFor, isWilayaAvailable } from "../lib/pricing";
import { isValidName, isValidPhone, normalizePhone, orderSchema } from "../lib/validation";
import { buildOrderWhatsAppMessage, normalizeWhatsAppNumber, whatsappUrl } from "../lib/whatsapp";
import { normalizeArabic } from "../lib/arabic";
import { csvCell } from "../lib/admin-orders";
import { defaultDelivery } from "../data/catalog-defaults";
import wilayas from "../data/wilayas.json";
import communes from "../data/communes.json";

test("phone normalisation and validation", () => {
  assert.equal(normalizePhone("+213 551-23-45-67"), "0551234567");
  assert.equal(normalizePhone("00213661234567"), "0661234567");
  assert.equal(normalizePhone("٠٥٥١٢٣٤٥٦٧"), "0551234567"); // Arabic-Indic digits
  assert.equal(normalizePhone("551234567"), "0551234567");
  for (const ok of ["0551234567", "0661234567", "0771234567", "+213771234567"]) assert.ok(isValidPhone(ok), ok);
  for (const bad of ["0451234567", "055123456", "05512345678", "abcdefghij", "", "0881234567"]) assert.ok(!isValidPhone(bad), bad);
});

test("name validation", () => {
  assert.ok(isValidName("محمد أمين"));
  assert.ok(isValidName("Karim Benali"));
  assert.ok(!isValidName("م"));
  assert.ok(!isValidName("<script>alert(1)</script>"));
  assert.ok(!isValidName("12345"));
});

test("pricing: final = offer + delivery, from DB-style rows", () => {
  const alger = defaultDelivery.find((d) => d.wilaya_code === 16)!;
  assert.equal(deliveryPriceFor(alger, "home"), 400);
  assert.equal(deliveryPriceFor(alger, "office"), 250);
  assert.deepEqual(computeTotals(3200, 400), { product: 3200, delivery: 400, final: 3600 });
  assert.deepEqual(computeTotals(1800, null), { product: 1800, delivery: 0, final: 1800 });
  const bordj = defaultDelivery.find((d) => d.wilaya_code === 50)!;
  assert.equal(deliveryPriceFor(bordj, "office"), null);
  assert.equal(deliveryPriceFor(bordj, "home"), 1800);
  assert.ok(!isWilayaAvailable(defaultDelivery.find((d) => d.wilaya_code === 54)));
});

test("delivery seed: owner-provided prices present, unknown wilayas disabled", () => {
  const by = (c: number) => defaultDelivery.find((d) => d.wilaya_code === c)!;
  assert.deepEqual([by(29).home_price, by(29).office_price], [700, 450]);
  assert.deepEqual([by(37).home_price, by(37).office_price], [1300, 850]);
  assert.deepEqual([by(43).home_price, by(43).office_price], [700, 400]);
  for (const c of [38, 39, 40, 41, 42, 51, 59, 69]) assert.equal(by(c).is_active, false, `wilaya ${c} must stay disabled`);
  assert.equal(defaultDelivery.length, 69);
});

test("location data is complete and consistent", () => {
  assert.equal(wilayas.length, 69);
  const map = communes as Record<string, string[]>;
  const total = Object.values(map).reduce((n, l) => n + l.length, 0);
  assert.equal(total, 1541);
  for (const w of wilayas) assert.ok(map[String(w.code)]?.length > 0, `wilaya ${w.code} has communes`);
});

test("order schema accepts a valid payload and has no price field", () => {
  const base = {
    clientToken: crypto.randomUUID(), name: "محمد أمين", phone: "0551234567", wilayaCode: 16, municipality: "الحراش",
    deliveryType: "home", offerId: 3, items: [{ color: "white", size: "L" }],
  };
  const r = orderSchema.safeParse({ ...base, final_total: 1, price: 1 });
  assert.ok(r.success);
  assert.ok(!("final_total" in (r.data as object)) && !("price" in (r.data as object)), "client price fields are stripped");
  assert.ok(!orderSchema.safeParse({ ...base, phone: "123" }).success);
  assert.ok(!orderSchema.safeParse({ ...base, items: [] }).success);
  assert.ok(!orderSchema.safeParse({ ...base, items: [{ color: "red", size: "L" }] }).success);
  assert.ok(!orderSchema.safeParse({ ...base, website: "http://spam" }).success, "honeypot rejects bots");
});

test("whatsapp message follows the requested template and is pre-filled only", () => {
  const msg = buildOrderWhatsAppMessage({
    id: "x", order_number: "SL251219-1001", duplicate: false, customer_name: "محمد", customer_phone: "0551234567",
    wilaya_name: "الجزائر", municipality_name: "الحراش", delivery_type: "home", offer_name: "3 قمصان", quantity: 2,
    product_total: 2400, delivery_price: 400, final_total: 2800,
    items: [{ color: "white", size: "L" }, { color: "black", size: "XL" }],
  });
  assert.ok(msg.startsWith("السلام عليكم، قمت بطلب منتج من متجركم."));
  assert.ok(msg.includes("رقم الطلبية: SL251219-1001"));
  assert.ok(msg.includes("الاسم: محمد"));
  assert.ok(msg.includes("العرض: 3 قمصان"));
  assert.ok(msg.includes("قميص 1: أبيض / L، قميص 2: أسود / XL"));
  assert.ok(msg.includes("المبلغ الإجمالي: 2,800 دج"));
  assert.ok(msg.endsWith("أريد التواصل معكم بخصوص طلبيتي."));
  const url = whatsappUrl("0550123456", msg);
  assert.ok(url.startsWith("https://wa.me/213550123456?text="));
  assert.ok(!url.includes("api.whatsapp.com/send?phone") && !url.includes("&send"), "never auto-sends");
  assert.equal(normalizeWhatsAppNumber("+213 550 12 34 56"), "213550123456");
});

test("arabic search normalisation", () => {
  assert.equal(normalizeArabic("أدرار"), normalizeArabic("ادرار"));
  assert.equal(normalizeArabic("المدية"), normalizeArabic("المديه"));
  assert.ok(normalizeArabic("برج بوعريريج").includes(normalizeArabic("بوعريريج")));
});

test("csv cells are protected against formula injection", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvCell("@x"), `"'@x"`);
  assert.equal(csvCell('a "q" b'), `"a ""q"" b"`);
  assert.equal(csvCell(null), `""`);
});
