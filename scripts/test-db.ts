// Applies every migration to an in-memory PostgreSQL (PGlite) with a minimal Supabase
// stub (roles, auth.uid(), storage tables) and exercises create_order + RLS.
// Run: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = new PGlite();
let passed = 0;
const ok = (name: string) => { passed++; console.log("  ✓", name); };

async function rejects(fn: () => Promise<unknown>, match: RegExp, name: string) {
  try { await fn(); } catch (e) {
    assert.match(String((e as Error).message), match, name);
    ok(name); return;
  }
  assert.fail("expected failure: " + name);
}

async function main() {
  await db.exec(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit int, allowed_mime_types text[]);
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema auth, storage to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
  `);
  const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) await db.exec(readFileSync("supabase/migrations/" + f, "utf8"));
  console.log(`Applied ${files.length} migrations`);

  const as = async (role: string, sub: string | null = null) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${sub ?? ""}', false); set role ${role};`);
  };
  const q = async <T = any>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const items = (n: number, size = "L") => JSON.stringify(Array.from({ length: n }, (_, i) => ({ color: i % 2 ? "black" : "white", size })));
  const order = (over: Record<string, unknown> = {}) => {
    const p = { token: crypto.randomUUID(), name: "محمد أمين", phone: "0551234567", wilaya: 16, commune: "الحراش", type: "home", offer: 3, items: items(3), ip: "iphash1", ...over };
    return q("select public.create_order($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) as r", [p.token, p.name, p.phone, p.wilaya, p.commune, p.type, p.offer, p.items, p.ip]).then((r) => r[0].r);
  };

  console.log("Reference data");
  await as("service_role");
  assert.equal((await q("select count(*)::int c from wilayas"))[0].c, 69); ok("69 wilayas");
  assert.equal((await q("select count(*)::int c from communes"))[0].c, 1541); ok("1541 communes");
  assert.equal((await q("select count(*)::int c from delivery_prices"))[0].c, 69); ok("69 delivery rows");
  const offers = await q("select quantity, price, reference_price, savings from offers order by sort_order");
  assert.deepEqual(offers.map((o: any) => [o.quantity, o.price]), [[1, 1800], [2, 2400], [3, 3200]]);
  assert.equal(offers[2].reference_price, 3900); assert.equal(offers[2].savings, 700); ok("offers 1800/2400/3200 (ref 3900, save 700)");
  const disabled = (await q("select wilaya_code from delivery_prices where not is_active order by 1")).map((r: any) => r.wilaya_code);
  assert.deepEqual(disabled, [38, 39, 40, 41, 42, 51, 54, 56, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69]); ok("only unpriced / no-delivery wilayas disabled");

  console.log("create_order");
  const a = await order();
  assert.equal(a.product_total, 3200); assert.equal(a.delivery_price, 400); assert.equal(a.final_total, 3600);
  assert.equal(a.items.length, 3); assert.match(a.order_number, /^SL\d{6}-\d+$/); assert.equal(a.duplicate, false);
  ok("server computes totals: 3200 + 400 = 3600");
  const b = await order({ offer: 1, items: items(1), phone: "0661234567", wilaya: 31, commune: "وهران", type: "office" });
  assert.equal(b.final_total, 1800 + 400); assert.notEqual(a.order_number, b.order_number); ok("office price + unique order numbers");
  const tok = crypto.randomUUID();
  const c1 = await order({ token: tok, phone: "0771111111", wilaya: 5, commune: "باتنة" });
  const c2 = await order({ token: tok, phone: "0771111111", wilaya: 5, commune: "باتنة" });
  assert.equal(c1.id, c2.id); assert.equal(c2.duplicate, true); ok("same client token is idempotent");
  const d = await order({ phone: "0771111111", wilaya: 5, commune: "باتنة" });
  assert.equal(d.duplicate, true); assert.equal(d.id, c1.id); ok("duplicate phone+offer+wilaya within 10 min is blocked");

  await rejects(() => order({ phone: "0881234567" }), /invalid_input/, "bad phone rejected");
  await rejects(() => order({ commune: "ليست بلدية", phone: "0551111112" }), /invalid_commune/, "commune must belong to wilaya");
  await rejects(() => order({ commune: "وهران", phone: "0551111113" }), /invalid_commune/, "commune of another wilaya rejected");
  const c38 = (await q("select name_ar from communes where wilaya_code=38 limit 1"))[0].name_ar;
  await rejects(() => order({ wilaya: 38, commune: c38, phone: "0551111114" }), /delivery_unavailable/, "unpriced wilaya (38) rejected");
  await rejects(() => order({ wilaya: 50, type: "office", commune: "برج باجي مختار", phone: "0551111115" }), /delivery_unavailable/, "no office delivery in wilaya 50");
  await rejects(() => order({ items: items(2), phone: "0551111116" }), /invalid_variant/, "item count must equal offer quantity");
  await rejects(() => order({ items: items(3, "XXXL"), phone: "0551111117" }), /invalid_variant/, "size not enabled for product rejected");
  await rejects(() => order({ offer: 999, phone: "0551111118" }), /invalid_offer/, "unknown offer rejected");
  await rejects(() => order({ type: "teleport", phone: "0551111119" }), /invalid_input/, "bad delivery type rejected");

  console.log("rate limit");
  for (let i = 0; i < 10; i++) {
    const w = [1, 2, 3, 4, 6, 7, 8, 9, 10, 12][i];
    const commune = (await q("select name_ar from communes where wilaya_code=$1 limit 1", [w]))[0].name_ar;
    // Different IPs so we don't trip the limiter while seeding; then hammer one IP.
    await order({ phone: `066000000${i}`, wilaya: w, commune, offer: 1, items: items(1), ip: "bulk-ip" });
  }
  await rejects(() => order({ phone: "0660000099", offer: 1, items: items(1), ip: "bulk-ip" }), /rate_limited/, "11th order from one IP in an hour is rate limited");

  console.log("Row Level Security");
  await as("anon");
  await rejects(() => q("select * from orders"), /permission denied/, "anon cannot read orders");
  await rejects(() => q("select * from order_items"), /permission denied/, "anon cannot read order_items");
  await rejects(() => q("insert into orders (customer_name) values ('x')"), /permission denied/, "anon cannot insert orders");
  await rejects(() => order({ phone: "0551111120" }), /permission denied/, "anon cannot call create_order");
  await rejects(() => q("select * from admin_profiles"), /permission denied/, "anon cannot read admin_profiles");
  assert.equal((await q("select count(*)::int c from offers"))[0].c, 3); ok("anon can read active offers");
  const keys = (await q("select key from store_settings")).map((r: any) => r.key);
  assert.ok(!keys.includes("sheets_spreadsheet_id") && !keys.includes("meta_purchase_event") && keys.includes("store_name")); ok("anon sees only public settings");
  await rejects(() => q("update delivery_prices set home_price = 1"), /permission denied/, "anon cannot edit delivery prices");

  await db.exec("reset role"); // test harness: create auth users as superuser
  const [{ id: strangerId }] = await q("insert into auth.users (email) values ('stranger@x.com') returning id");
  const [{ id: adminId }] = await q("insert into auth.users (email) values ('owner@x.com') returning id");
  await q("insert into admin_profiles (user_id, role) values ($1, 'owner')", [adminId]);

  await as("authenticated", strangerId);
  assert.equal((await q("select count(*)::int c from orders"))[0].c, 0); ok("signed-in non-admin sees 0 orders");
  assert.equal((await q("update orders set order_status='cancelled' returning id")).length, 0); ok("signed-in non-admin cannot update orders");
  assert.equal((await q("update delivery_prices set home_price = 1 returning id")).length, 0); ok("signed-in non-admin cannot edit delivery prices");
  await rejects(() => q("insert into admin_profiles (user_id, role) values ($1,'owner')", [strangerId]), /permission denied/, "cannot self-promote to admin");
  await rejects(() => q("delete from orders"), /permission denied/, "cannot delete orders");
  await rejects(() => q("select public.admin_stats()"), /forbidden/, "admin_stats refuses non-admins");

  await as("authenticated", adminId);
  const total = (await q("select count(*)::int c from orders"))[0].c;
  assert.equal(total, 13); ok(`admin sees all orders (${total})`);
  const upd = await q("update orders set order_status='confirmed', notes='تم الاتصال' where order_number=$1 returning order_status", [a.order_number]);
  assert.equal(upd[0].order_status, "confirmed"); ok("admin can update status + notes");
  assert.equal((await q("update delivery_prices set home_price = 650 where wilaya_code = 16 returning home_price"))[0].home_price, 650); ok("admin can edit delivery price");
  await rejects(() => q("insert into orders (customer_name) values ('x')"), /permission denied/, "even admin cannot insert orders directly");
  const st = (await q("select public.admin_stats() as s"))[0].s;
  assert.equal(st.total_orders, 13); assert.equal(st.daily.length, 14); assert.equal(st.by_status.confirmed, 1); assert.ok(st.total_sales > 0); ok("admin_stats works for admins");

  // --- shipping / telegram upgrade (migration 700)
  const trk = "ECTEST0001";
  const sh = await q("update orders set tracking_number=$2, shipping_provider='ecotrack', shipping_state='created' where order_number=$1 returning shipping_state", [a.order_number, trk]);
  assert.equal(sh[0].shipping_state, "created"); ok("admin can store tracking number");
  await rejects(() => q("update orders set shipping_state='bogus' where order_number=$1", [a.order_number]), /shipping_state/, "shipping_state is constrained");
  await rejects(() => q("update orders set tracking_number=$2 where order_number<>$1 and id in (select id from orders where order_number<>$1 limit 1)", [a.order_number, trk]), /unique|duplicate/, "tracking number is unique");
  await as("authenticated", strangerId);
  assert.equal((await q("select count(*)::int c from store_settings where key like 'ecotrack%' or key like 'telegram%'"))[0].c, 0); ok("shipping/telegram settings are not public");
  await as("anon");
  assert.equal((await q("select count(*)::int c from store_settings where key like 'ecotrack%' or key like 'telegram%' or key='meta_test_event_code'"))[0].c, 0); ok("anon cannot read shipping/telegram settings");
  await as("authenticated", adminId);
  assert.equal((await q("select count(*)::int c from store_settings where key in ('ecotrack_enabled','ecotrack_base_url','telegram_enabled','meta_capi_enabled')"))[0].c, 4); ok("admin sees the new settings");

  // --- visits (migration 800)
  await as("service_role");
  await q("insert into visits (visitor_id, country, region_code, wilaya_code, device, source) values ('aaaaaaaa-1','DZ','16',16,'mobile','facebook.com'),('aaaaaaaa-1','DZ','16',16,'mobile','facebook.com'),('bbbbbbbb-2','DZ','31',31,'desktop',null),('cccccccc-3','FR','75',null,'mobile',null)");
  ok("server can record visits");
  await as("anon");
  await rejects(() => q("insert into visits (visitor_id) values ('zzzzzzzz-9')"), /permission denied/, "anon cannot write visits");
  await rejects(() => q("select * from visits"), /permission denied/, "anon cannot read visits");
  await rejects(() => q("select public.visit_stats(7)"), /permission denied/, "anon cannot call visit_stats");
  await as("authenticated", strangerId);
  assert.equal((await q("select count(*)::int c from visits"))[0].c, 0); ok("non-admin sees no visits");
  await rejects(() => q("select public.visit_stats(7)"), /forbidden/, "visit_stats refuses non-admins");
  await as("authenticated", adminId);
  const vs = (await q("select public.visit_stats(7) as s"))[0].s;
  assert.equal(vs.views, 4); assert.equal(vs.visitors, 3); assert.equal(vs.daily.length, 7);
  assert.equal(vs.by_wilaya[0].code, 16); assert.equal(vs.by_wilaya[0].visitors, 1);
  assert.ok(!vs.by_wilaya.some((w: { visitors: number; code: number }) => w.code === 0 && w.visitors > 1));
  ok("visit_stats counts unique visitors per wilaya");

  await as("service_role");
  await rejects(() => q("update orders set final_total = 1 where order_number=$1", [a.order_number]), /orders_total_matches/, "DB constraint keeps final = product + delivery");

  console.log(`\nAll ${passed} database checks passed.`);
}
main().catch((e) => { console.error("\nFAILED:", e); process.exit(1); });
