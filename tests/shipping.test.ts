import test from "node:test";
import assert from "node:assert/strict";
import { matchCommune, normalizeBaseUrl, SHIP_AS, shipWilayaCode, type EcoCommune } from "../lib/ecotrack";
import { escapeHtml } from "../lib/telegram";
import { DELIVERED_STATUSES, shippingStatusLabel } from "../lib/shipping-status";
import wilayas from "../data/wilayas.json";

const list: EcoCommune[] = ["Alger Centre", "Bab El Oued", "Hussein Dey", "El Harrach", "Sidi M'Hamed"].map((nom) => ({ nom, wilaya_id: 16, code_postal: "16000", has_stop_desk: 1 }));

test("new wilayas ship as their parent wilaya, couriers only know 1-58", () => {
  assert.equal(shipWilayaCode(16), 16);
  assert.equal(shipWilayaCode(58), 58);
  for (let c = 59; c <= 69; c++) {
    const p = shipWilayaCode(c);
    assert.ok(p && p >= 1 && p <= 58, `wilaya ${c}`);
  }
  assert.equal(Object.keys(SHIP_AS).length, 11);
  assert.equal(shipWilayaCode(99), null);
  assert.ok(wilayas.some((w) => w.code === 69));
});

test("base URL accepts only https ecotrack.dz hosts", () => {
  assert.equal(normalizeBaseUrl("https://Demo.ecotrack.dz/"), "https://demo.ecotrack.dz");
  assert.equal(normalizeBaseUrl("demo.ecotrack.dz"), "https://demo.ecotrack.dz");
  for (const bad of ["http://demo.ecotrack.dz", "https://evil.com", "https://ecotrack.dz.evil.com", "https://evilecotrack.dz", "not a url"]) {
    assert.throws(() => normalizeBaseUrl(bad), bad);
  }
});

test("commune matching is accent/case-insensitive, with suggestions otherwise", () => {
  assert.equal(matchCommune("alger centre", list).exact?.nom, "Alger Centre");
  assert.equal(matchCommune("Sidi M'Hamed", list).exact?.nom, "Sidi M'Hamed");
  assert.equal(matchCommune("Hüssein Dey", list).exact?.nom, "Hussein Dey");
  const m = matchCommune("Hussen Dey", list);
  assert.equal(m.exact, null);
  assert.equal(m.suggestions[0]?.nom, "Hussein Dey");
  assert.equal(matchCommune("Tamanrasset", list).suggestions.length, 0);
  assert.equal(matchCommune("", list).exact, null);
});

test("telegram messages escape HTML", () => {
  assert.equal(escapeHtml("<b>a & b</b>"), "&lt;b&gt;a &amp; b&lt;/b&gt;");
});

test("shipping status labels", () => {
  assert.ok(DELIVERED_STATUSES.has("livred"));
  assert.ok(!DELIVERED_STATUSES.has("en_livraison"));
  assert.equal(shippingStatusLabel("livred"), "تم التوصيل");
  assert.equal(shippingStatusLabel("unknown_x"), "unknown_x");
  assert.equal(shippingStatusLabel(null), "—");
});

import { deviceFromUA, isBot, sourceFrom, wilayaFromRegion } from "../lib/visit";
test("visit helpers", () => {
  assert.equal(wilayaFromRegion("DZ", "16"), 16);
  assert.equal(wilayaFromRegion("DZ", "5"), 5);
  assert.equal(wilayaFromRegion("DZ", "00"), null);
  assert.equal(wilayaFromRegion("DZ", "ABC"), null);
  assert.equal(wilayaFromRegion("FR", "75"), null);
  assert.equal(wilayaFromRegion(null, "16"), null);
  assert.ok(isBot("Googlebot/2.1") && isBot(null) && isBot("facebookexternalhit/1.1"));
  assert.ok(!isBot("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) AppleWebKit Mobile Safari"));
  assert.equal(deviceFromUA("Mozilla/5.0 (Linux; Android 13) Mobile"), "mobile");
  assert.equal(deviceFromUA("Mozilla/5.0 (Windows NT 10.0)"), "desktop");
  assert.equal(sourceFrom("TikTok", "https://x.com", "shop.dz"), "tiktok");
  assert.equal(sourceFrom(null, "https://m.facebook.com/", "shop.dz"), "facebook.com");
  assert.equal(sourceFrom(null, "https://shop.dz/x", "shop.dz"), null);
  assert.equal(sourceFrom(null, "", "shop.dz"), null);
});
