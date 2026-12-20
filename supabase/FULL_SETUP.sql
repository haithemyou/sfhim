-- =====================================================================
-- FULL SETUP (يمسح جداول المتجر القديمة ثم ينشئ كل شيء من جديد)
-- الصق هذا الملف كاملاً في Supabase > SQL Editor ثم اضغط Run مرة واحدة.
-- تحذير: يحذف أي بيانات موجودة في جداول المتجر فقط (wilayas, orders, ...).
-- =====================================================================

drop policy if exists "product images: admin insert" on storage.objects;
drop policy if exists "product images: admin update" on storage.objects;
drop policy if exists "product images: admin delete" on storage.objects;
drop table if exists public.visits, public.order_items, public.orders, public.delivery_prices,
  public.offers, public.products, public.store_settings, public.admin_profiles,
  public.communes, public.wilayas cascade;
drop sequence if exists public.order_number_seq;
drop type if exists public.order_status;
drop function if exists public.create_order(uuid,text,text,integer,text,text,integer,jsonb,text);
drop function if exists public.order_summary(uuid,boolean);
drop function if exists public.admin_stats();
drop function if exists public.is_admin();
drop function if exists public.set_updated_at();



-- ######## 20250101000100_schema.sql ########
-- =====================================================================
-- Schema: Slim For Him store
-- All money values are whole Algerian Dinars (integer).
-- =====================================================================

create type public.order_status as enum
  ('new', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled');

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Locations (reference data, public read)
-- ---------------------------------------------------------------------
create table public.wilayas (
  code     smallint primary key check (code between 1 and 99),
  name_ar  text not null,
  name_fr  text not null
);

create table public.communes (
  id           integer generated always as identity primary key,
  wilaya_code  smallint not null references public.wilayas (code) on delete cascade,
  name_ar      text not null,
  name_fr      text not null,
  unique (wilaya_code, name_ar)
);
create index communes_wilaya_idx on public.communes (wilaya_code);

-- ---------------------------------------------------------------------
-- Catalog
-- ---------------------------------------------------------------------
create table public.products (
  id           uuid primary key default gen_random_uuid(),
  slug         text not null unique,
  name         text not null check (char_length(name) between 2 and 200),
  description  text not null default '',
  images       text[] not null default '{}',
  colors       text[] not null default '{white,black}',
  sizes        text[] not null default '{S,M,L,XL,XXL}',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create trigger products_updated before update on public.products
  for each row execute function public.set_updated_at();

create table public.offers (
  id               integer generated always as identity primary key,
  product_id       uuid not null references public.products (id) on delete cascade,
  name             text not null,
  quantity         integer not null check (quantity between 1 and 3),  -- sheet has 3 shirt columns
  price            integer not null check (price >= 0),
  reference_price  integer check (reference_price is null or reference_price >= 0),
  savings          integer check (savings is null or savings >= 0),
  savings_label    text,                 -- e.g. «وفّر 700 دج»
  badge_text       text,                 -- e.g. «العرض الأكثر طلباً»
  is_featured      boolean not null default false,
  sort_order       integer not null default 0,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index offers_product_idx on public.offers (product_id, sort_order);
create trigger offers_updated before update on public.offers
  for each row execute function public.set_updated_at();

-- One row per wilaya. NULL price = not available for that delivery type.
create table public.delivery_prices (
  id            integer generated always as identity primary key,
  wilaya_code   smallint not null unique references public.wilayas (code) on delete cascade,
  wilaya_name   text not null,
  home_price    integer check (home_price is null or home_price >= 0),    -- التوصيل للمنزل
  office_price  integer check (office_price is null or office_price >= 0),-- التوصيل للمكتب
  is_active     boolean not null default true,
  updated_at    timestamptz not null default now()
);
create trigger delivery_prices_updated before update on public.delivery_prices
  for each row execute function public.set_updated_at();

create table public.store_settings (
  key         text primary key,
  value       text not null default '',
  is_public   boolean not null default false,
  updated_at  timestamptz not null default now()
);
create trigger store_settings_updated before update on public.store_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Admins (rows are created only by the owner via SQL / create-admin script)
-- ---------------------------------------------------------------------
create table public.admin_profiles (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null unique references auth.users (id) on delete cascade,
  role        text not null default 'admin' check (role in ('owner', 'admin')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------
create sequence public.order_number_seq start 1001;

create table public.orders (
  id                  uuid primary key default gen_random_uuid(),
  order_number        text not null unique
                        default ('SL' || to_char(now() at time zone 'Africa/Algiers', 'YYMMDD')
                                 || '-' || nextval('public.order_number_seq')::text),
  client_token        uuid unique,       -- idempotency key from the browser
  customer_name       text not null check (char_length(customer_name) between 2 and 80),
  customer_phone      text not null check (customer_phone ~ '^0[567][0-9]{8}$'),
  wilaya_code         smallint not null references public.wilayas (code),
  wilaya_name         text not null,
  municipality_name   text not null,
  delivery_type       text not null check (delivery_type in ('home', 'office')),
  offer_id            integer references public.offers (id) on delete set null,
  offer_name          text not null,
  quantity            integer not null check (quantity >= 1),
  product_total       integer not null check (product_total >= 0),
  delivery_price      integer not null check (delivery_price >= 0),
  final_total         integer not null check (final_total >= 0),
  order_status        public.order_status not null default 'new',
  notes               text,
  ip_hash             text,
  -- Google Sheets synchronisation queue
  sheet_sync_status   text not null default 'pending'
                        check (sheet_sync_status in ('pending', 'synced', 'failed', 'disabled')),
  sheet_sync_attempts integer not null default 0,
  sheet_sync_error    text,
  sheet_synced_at     timestamptz,
  -- Meta tracking bookkeeping (prevents duplicate server events)
  meta_lead_sent_at     timestamptz,
  meta_purchase_sent_at timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint orders_total_matches check (final_total = product_total + delivery_price)
);
create index orders_created_idx  on public.orders (created_at desc);
create index orders_status_idx   on public.orders (order_status);
create index orders_phone_idx    on public.orders (customer_phone);
create index orders_wilaya_idx   on public.orders (wilaya_code);
create index orders_ip_idx       on public.orders (ip_hash, created_at);
create index orders_sheet_idx    on public.orders (sheet_sync_status) where sheet_sync_status <> 'synced';
create trigger orders_updated before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id            uuid primary key default gen_random_uuid(),
  order_id      uuid not null references public.orders (id) on delete cascade,
  item_index    smallint not null check (item_index >= 1),
  product_id    uuid references public.products (id) on delete set null,
  product_name  text not null,
  color         text not null check (color in ('white', 'black')),
  size          text not null check (size in ('S', 'M', 'L', 'XL', 'XXL', 'XXXL')),
  quantity      integer not null default 1 check (quantity >= 1),
  unique (order_id, item_index)
);
create index order_items_order_idx on public.order_items (order_id);

-- ######## 20250101000200_functions_rls.sql ########
-- =====================================================================
-- Functions, grants and Row Level Security
-- =====================================================================

-- Is the current JWT user an administrator?
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.admin_profiles where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated, service_role;

-- Public-safe order summary (used by create_order only; never exposed to anon).
create or replace function public.order_summary(p_order_id uuid, p_duplicate boolean)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', o.id,
    'order_number', o.order_number,
    'duplicate', p_duplicate,
    'customer_name', o.customer_name,
    'customer_phone', o.customer_phone,
    'wilaya_name', o.wilaya_name,
    'municipality_name', o.municipality_name,
    'delivery_type', o.delivery_type,
    'offer_name', o.offer_name,
    'quantity', o.quantity,
    'product_total', o.product_total,
    'delivery_price', o.delivery_price,
    'final_total', o.final_total,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('color', i.color, 'size', i.size) order by i.item_index)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb)
  )
  from public.orders o where o.id = p_order_id;
$$;
revoke all on function public.order_summary(uuid, boolean) from public, anon, authenticated;
grant execute on function public.order_summary(uuid, boolean) to service_role;

-- ---------------------------------------------------------------------
-- create_order: the ONLY way an order enters the database.
-- Prices are computed here from the offers / delivery_prices tables; nothing
-- price-related is accepted from the browser. Runs in one transaction.
-- Errors (message = machine code): rate_limited, invalid_input, invalid_offer,
-- invalid_variant, invalid_wilaya, delivery_unavailable, invalid_commune.
-- ---------------------------------------------------------------------
create or replace function public.create_order(
  p_client_token  uuid,
  p_name          text,
  p_phone         text,
  p_wilaya_code   integer,
  p_commune       text,
  p_delivery_type text,
  p_offer_id      integer,
  p_items         jsonb,
  p_ip_hash       text default null
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_name     text := btrim(coalesce(p_name, ''));
  v_phone    text := btrim(coalesce(p_phone, ''));
  v_commune  text := btrim(coalesce(p_commune, ''));
  v_existing uuid;
  v_offer    public.offers;
  v_product  public.products;
  v_deliv    public.delivery_prices;
  v_dprice   integer;
  v_order    public.orders;
  v_item     jsonb;
  v_idx      integer := 0;
  v_recent   integer;
begin
  -- 1. Idempotency: same browser token => same order.
  if p_client_token is not null then
    select id into v_existing from public.orders where client_token = p_client_token;
    if found then return public.order_summary(v_existing, true); end if;
  end if;

  -- 2. Basic input validation (the API validates too; this is the last line of defence).
  if char_length(v_name) < 2 or char_length(v_name) > 80
     or v_phone !~ '^0[567][0-9]{8}$'
     or p_delivery_type not in ('home', 'office')
     or p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_input';
  end if;

  -- 3. Duplicate guard: same phone + offer + wilaya within 10 minutes.
  select id into v_existing from public.orders
   where customer_phone = v_phone and offer_id = p_offer_id and wilaya_code = p_wilaya_code
     and order_status <> 'cancelled' and created_at > now() - interval '10 minutes'
   order by created_at desc limit 1;
  if found then return public.order_summary(v_existing, true); end if;

  -- 4. Rate limit per hashed IP.
  if p_ip_hash is not null then
    select count(*) into v_recent from public.orders
     where ip_hash = p_ip_hash and created_at > now() - interval '1 hour';
    if v_recent >= 10 then raise exception 'rate_limited'; end if;
  end if;

  -- 5. Offer + product.
  select * into v_offer from public.offers where id = p_offer_id and is_active;
  if not found then raise exception 'invalid_offer'; end if;
  select * into v_product from public.products where id = v_offer.product_id and is_active;
  if not found then raise exception 'invalid_offer'; end if;

  -- 6. Variants: exactly one {color,size} per shirt, all allowed.
  if jsonb_array_length(p_items) <> v_offer.quantity then raise exception 'invalid_variant'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    if not coalesce((v_item ->> 'color') = any (v_product.colors), false)
       or not coalesce((v_item ->> 'size') = any (v_product.sizes), false) then
      raise exception 'invalid_variant';
    end if;
  end loop;

  -- 7. Delivery price from the database.
  select * into v_deliv from public.delivery_prices where wilaya_code = p_wilaya_code;
  if not found then raise exception 'invalid_wilaya'; end if;
  v_dprice := case p_delivery_type when 'home' then v_deliv.home_price else v_deliv.office_price end;
  if not v_deliv.is_active or v_dprice is null then raise exception 'delivery_unavailable'; end if;

  -- 8. Commune must belong to the wilaya.
  if not exists (select 1 from public.communes where wilaya_code = p_wilaya_code and name_ar = v_commune) then
    raise exception 'invalid_commune';
  end if;

  -- 9. Insert (order + items) atomically.
  insert into public.orders (
    client_token, customer_name, customer_phone, wilaya_code, wilaya_name, municipality_name,
    delivery_type, offer_id, offer_name, quantity, product_total, delivery_price, final_total, ip_hash
  ) values (
    p_client_token, v_name, v_phone, p_wilaya_code, v_deliv.wilaya_name, v_commune,
    p_delivery_type, v_offer.id, v_offer.name, v_offer.quantity, v_offer.price, v_dprice,
    v_offer.price + v_dprice, p_ip_hash
  ) returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_idx := v_idx + 1;
    insert into public.order_items (order_id, item_index, product_id, product_name, color, size, quantity)
    values (v_order.id, v_idx, v_product.id, v_product.name, v_item ->> 'color', v_item ->> 'size', 1);
  end loop;

  return public.order_summary(v_order.id, false);
end $$;
revoke all on function public.create_order(uuid, text, text, integer, text, text, integer, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.create_order(uuid, text, text, integer, text, text, integer, jsonb, text)
  to service_role;

-- ---------------------------------------------------------------------
-- Grants (explicit, so this works whatever the project's default privileges are)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated, service_role;
grant usage, select on sequence public.order_number_seq to service_role;

grant select on public.wilayas, public.communes, public.products, public.offers,
                public.delivery_prices, public.store_settings to anon, authenticated;
grant insert, update, delete on public.wilayas, public.communes, public.products, public.offers,
                public.delivery_prices, public.store_settings to authenticated;
grant select on public.admin_profiles to authenticated;
grant select, update on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant all on all tables in schema public to service_role;
-- Defence in depth: anonymous visitors can never touch order tables.
revoke all on public.orders, public.order_items, public.admin_profiles from anon;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.wilayas         enable row level security;
alter table public.communes        enable row level security;
alter table public.products        enable row level security;
alter table public.offers          enable row level security;
alter table public.delivery_prices enable row level security;
alter table public.store_settings  enable row level security;
alter table public.admin_profiles  enable row level security;
alter table public.orders          enable row level security;
alter table public.order_items     enable row level security;

-- Reference data: anyone reads, admins write.
create policy wilayas_read  on public.wilayas  for select using (true);
create policy communes_read on public.communes for select using (true);
create policy wilayas_admin  on public.wilayas  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy communes_admin on public.communes for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Catalog: public sees only active rows; admins see/modify everything.
create policy products_read on public.products for select using (is_active or (select public.is_admin()));
create policy products_admin on public.products for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy offers_read on public.offers for select using (is_active or (select public.is_admin()));
create policy offers_admin on public.offers for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy delivery_read on public.delivery_prices for select using (true);
create policy delivery_admin on public.delivery_prices for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Settings: public only sees rows flagged is_public.
create policy settings_read on public.store_settings for select
  using (is_public or (select public.is_admin()));
create policy settings_admin on public.store_settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- Admin profiles: a user can read only their own row. Writes: service role only.
create policy admin_profiles_self on public.admin_profiles for select to authenticated
  using (user_id = (select auth.uid()));

-- Orders: only administrators can read or update. Nobody can insert/delete through the
-- API; inserts happen exclusively through create_order() with the service role.
create policy orders_admin_read on public.orders for select to authenticated
  using ((select public.is_admin()));
create policy orders_admin_update on public.orders for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy order_items_admin_read on public.order_items for select to authenticated
  using ((select public.is_admin()));

-- ######## 20250101000250_admin_stats.sql ########
-- =====================================================================
-- Dashboard statistics (aggregated in the database; admin only)
-- =====================================================================
create or replace function public.admin_stats()
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_orders',     (select count(*) from orders),
    'by_status',        coalesce((select jsonb_object_agg(order_status, c)
                                   from (select order_status, count(*) c from orders group by 1) s), '{}'::jsonb),
    -- Sales exclude cancelled orders.
    'total_sales',      coalesce((select sum(final_total) from orders where order_status <> 'cancelled'), 0),
    'delivered_sales',  coalesce((select sum(final_total) from orders where order_status = 'delivered'), 0),
    'daily',            coalesce((
        select jsonb_agg(jsonb_build_object('day', d::date, 'orders', coalesce(o.c, 0), 'sales', coalesce(o.s, 0)) order by d)
        from generate_series((now() at time zone 'Africa/Algiers')::date - 13,
                             (now() at time zone 'Africa/Algiers')::date, interval '1 day') d
        left join (
          select (created_at at time zone 'Africa/Algiers')::date as dy, count(*) as c,
                 sum(final_total) filter (where order_status <> 'cancelled') as s
          from orders group by 1) o on o.dy = d::date), '[]'::jsonb),
    'top_wilayas',      coalesce((
        select jsonb_agg(t) from (
          select wilaya_name, count(*) orders from orders
          where order_status <> 'cancelled' group by 1 order by 2 desc limit 5) t), '[]'::jsonb),
    'sheet_sync',       coalesce((select jsonb_object_agg(sheet_sync_status, c)
                                   from (select sheet_sync_status, count(*) c from orders group by 1) s), '{}'::jsonb)
  ) into v;
  return v;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated, service_role;

-- ######## 20250101000300_seed_locations.sql ########
-- GENERATED by scripts/generate-location-data.mjs — do not edit by hand.
-- Source: geoalgeria (MIT) — 69 wilayas, 1,541 communes.

insert into public.wilayas (code, name_ar, name_fr) values
(1, 'أدرار', 'Adrar'),
(2, 'الشلف', 'Chlef'),
(3, 'الأغواط', 'Laghouat'),
(4, 'أم البواقي', 'Oum El Bouaghi'),
(5, 'باتنة', 'Batna'),
(6, 'بجاية', 'Béjaïa'),
(7, 'بسكرة', 'Biskra'),
(8, 'بشار', 'Béchar'),
(9, 'البليدة', 'Blida'),
(10, 'البويرة', 'Bouira'),
(11, 'تمنراست', 'Tamanrasset'),
(12, 'تبسة', 'Tébessa'),
(13, 'تلمسان', 'Tlemcen'),
(14, 'تيارت', 'Tiaret'),
(15, 'تيزي وزو', 'Tizi Ouzou'),
(16, 'الجزائر', 'Alger'),
(17, 'الجلفة', 'Djelfa'),
(18, 'جيجل', 'Jijel'),
(19, 'سطيف', 'Sétif'),
(20, 'سعيدة', 'Saïda'),
(21, 'سكيكدة', 'Skikda'),
(22, 'سيدي بلعباس', 'Sidi Bel Abbès'),
(23, 'عنابة', 'Annaba'),
(24, 'قالمة', 'Guelma'),
(25, 'قسنطينة', 'Constantine'),
(26, 'المدية', 'Médéa'),
(27, 'مستغانم', 'Mostaganem'),
(28, 'المسيلة', 'M''Sila'),
(29, 'معسكر', 'Mascara'),
(30, 'ورقلة', 'Ouargla'),
(31, 'وهران', 'Oran'),
(32, 'البيض', 'El Bayadh'),
(33, 'إليزي', 'Illizi'),
(34, 'برج بوعريريج', 'Bordj Bou Arreridj'),
(35, 'بومرداس', 'Boumerdès'),
(36, 'الطارف', 'El Tarf'),
(37, 'تندوف', 'Tindouf'),
(38, 'تيسمسيلت', 'Tissemsilt'),
(39, 'الوادي', 'El Oued'),
(40, 'خنشلة', 'Khenchela'),
(41, 'سوق أهراس', 'Souk Ahras'),
(42, 'تيبازة', 'Tipaza'),
(43, 'ميلة', 'Mila'),
(44, 'عين الدفلى', 'Aïn Defla'),
(45, 'النعامة', 'Naâma'),
(46, 'عين تموشنت', 'Aïn Témouchent'),
(47, 'غرداية', 'Ghardaïa'),
(48, 'غليزان', 'Relizane'),
(49, 'تيميمون', 'Timimoun'),
(50, 'برج باجي مختار', 'Bordj Badji Mokhtar'),
(51, 'أولاد جلال', 'Ouled Djellal'),
(52, 'بني عباس', 'Béni Abbès'),
(53, 'إن صالح', 'In Salah'),
(54, 'عين قزام', 'In Guezzam'),
(55, 'تقرت', 'Touggourt'),
(56, 'جانت', 'Djanet'),
(57, 'المغير', 'El M''Ghair'),
(58, 'المنيعة', 'El Meniaa'),
(59, 'آفلو', 'Aflou'),
(60, 'بريكة', 'Barika'),
(61, 'القنطرة', 'El Kantara'),
(62, 'بئر العاتر', 'Bir El Ater'),
(63, 'العريشة', 'El Aricha'),
(64, 'قصر الشلالة', 'Ksar Chellala'),
(65, 'عين وسارة', 'Aïn Ouessara'),
(66, 'مسعد', 'Messaad'),
(67, 'قصر البخاري', 'Ksar El Boukhari'),
(68, 'بوسعادة', 'Bou Saâda'),
(69, 'الأبيض سيدي الشيخ', 'El Abiodh Sidi Cheikh')
on conflict (code) do update set name_ar = excluded.name_ar, name_fr = excluded.name_fr;

insert into public.communes (wilaya_code, name_ar, name_fr) values
(1, 'أدرار', 'Adrar'),
(1, 'اقبلي', 'Akabli'),
(1, 'السبع', 'Sebaa'),
(1, 'إن زغمير', 'In Zghmir'),
(1, 'أولاد أحمد تيمي', 'Ouled Ahmed Timmi'),
(1, 'أولف', 'Aoulef'),
(1, 'بودة', 'Bouda'),
(1, 'تامست', 'Tamest'),
(1, 'تامنطيط', 'Tamantit'),
(1, 'تسابيت', 'Tsabit'),
(1, 'تيت', 'Tit'),
(1, 'تيمقتن', 'Timekten'),
(1, 'رقان', 'Reggane'),
(1, 'زاوية كنتة', 'Zaouiet Kounta'),
(1, 'سالي', 'Sali'),
(1, 'فنوغيل', 'Fenoughil'),
(2, 'أبو الحسن', 'Abou El Hassane'),
(2, 'الأبيض مجاجة', 'Labiod Medjadja'),
(2, 'الحجاج', 'El Hadjadj'),
(2, 'الزبوجة', 'Zeboudja'),
(2, 'الشطية', 'Chettia'),
(2, 'الشلف', 'Chlef'),
(2, 'الصبحة', 'Sobha'),
(2, 'الظهرة', 'Dahra'),
(2, 'الكريمية', 'El Karimia'),
(2, 'المرسى', 'El Marsa'),
(2, 'الهرانفة', 'Herenfa'),
(2, 'أم الدروع', 'Oum Drou'),
(2, 'أولاد بن عبد القادر', 'Ouled Ben Abdelkader'),
(2, 'أولاد عباس', 'Ouled Abbes'),
(2, 'أولاد فارس', 'Ouled Fares'),
(2, 'بريرة', 'Breira'),
(2, 'بنايرية', 'Benairia'),
(2, 'بني بوعتاب', 'Beni Bouattab'),
(2, 'بني حواء', 'Beni Haoua'),
(2, 'بني راشد', 'Beni Rached'),
(2, 'بوزغاية', 'Bouzeghaia'),
(2, 'بوقادير', 'Boukadir'),
(2, 'تاجنة', 'Tadjena'),
(2, 'تاوقريت', 'Taougrit'),
(2, 'تلعصة', 'Talassa'),
(2, 'تنس', 'Tenes'),
(2, 'حرشون', 'Harchoun'),
(2, 'سنجاس', 'Sendjas'),
(2, 'سيدي عبد الرحمن', 'Sidi Abderrahmane'),
(2, 'سيدي عكاشة', 'Sidi Akkacha'),
(2, 'عين مران', 'Ain Merane'),
(2, 'مصدق', 'Moussadek'),
(2, 'وادي الفضة', 'Oued Fodda'),
(2, 'وادي سلي', 'Oued Sly'),
(2, 'وادي قوسين', 'Oued Goussine'),
(3, 'الأغواط', 'Laghouat'),
(3, 'الحويطة', 'El Haouita'),
(3, 'الخنق', 'Kheneg'),
(3, 'العسافية', 'El Assafia'),
(3, 'بن ناصر بن شهرة', 'Benacer Benchohra'),
(3, 'تاجرونة', 'Tadjrouna'),
(3, 'تاجموت', 'Tadjemout'),
(3, 'حاسي الدلاعة', 'Hassi Delaa'),
(3, 'حاسي الرمل', 'Hassi R''Mel'),
(3, 'سيدي مخلوف', 'Sidi Makhlouf'),
(3, 'عين ماضي', 'Aïn Madhi'),
(3, 'قصر الحيران', 'Ksar El Hirane'),
(4, 'البلالة', 'El Belala'),
(4, 'الجازية', 'El Djazia'),
(4, 'الحرملية', 'El Harmilia'),
(4, 'الرحية', 'Rahia'),
(4, 'الزرق', 'Zorg'),
(4, 'الضلعة', 'Dhalaa'),
(4, 'العامرية', 'El Amiria'),
(4, 'الفجوج بوغرارة سعودي', 'El Fedjoudj Boughrara Sa'),
(4, 'أم البواقي', 'Oum El Bouaghi'),
(4, 'أولاد حملة', 'Ouled Hamla'),
(4, 'أولاد زواي', 'Ouled Zouai'),
(4, 'أولاد قاسم', 'Ouled Gacem'),
(4, 'بئر الشهداء', 'Bir Chouhada'),
(4, 'بحير الشرقي', 'Behir Chergui'),
(4, 'بريش', 'Berriche'),
(4, 'سوق نعمان', 'Souk Naamane'),
(4, 'سيقوس', 'Sigus'),
(4, 'عين البيضاء', 'Ain Beida'),
(4, 'عين الديس', 'Ain Diss'),
(4, 'عين الزيتون', 'Ain Zitoun'),
(4, 'عين ببوش', 'Ain Babouche'),
(4, 'عين فكرون', 'Ain Fekroun'),
(4, 'عين كرشة', 'Ain Kercha'),
(4, 'عين مليلة', 'Ain M''lila'),
(4, 'فكيرينة', 'Fkirina'),
(4, 'قصر الصباحي', 'Ksar Sbahi'),
(4, 'مسكيانة', 'Meskiana'),
(4, 'هنشير تومغني', 'Hanchir Toumghani'),
(4, 'وادي نيني', 'Oued Nini'),
(5, 'آريس', 'Arris'),
(5, 'الحاسي', 'El Hassi'),
(5, 'الرحبات', 'Rahbat'),
(5, 'الشمرة', 'Chemora'),
(5, 'القصبات', 'Gosbat'),
(5, 'القيقبة', 'Guigba'),
(5, 'المعذر', 'Elmadher'),
(5, 'أولاد سلام', 'Ouled Sellem'),
(5, 'أولاد سي سليمان', 'Ouled Si Slimane'),
(5, 'أولاد عوف', 'Ouled Aouf'),
(5, 'أولاد فاضل', 'Ouled Fadel'),
(5, 'إيشمول', 'Ichmoul'),
(5, 'إينوغيسن', 'Inoughissene'),
(5, 'باتنة', 'Batna'),
(5, 'بني فضالة الحقانية', 'Béni Fedhala El Hakania'),
(5, 'بوزينة', 'Bouzina'),
(5, 'بولهيلات', 'Boulhilat'),
(5, 'بومقر', 'Boumagueur'),
(5, 'بومية', 'Boumia'),
(5, 'تازولت', 'Tazoult'),
(5, 'تاكسلانت', 'Taxlent'),
(5, 'تالخمت', 'Talkhamt'),
(5, 'تكوت', 'T''Kout'),
(5, 'تيغانمين', 'Tighanimine'),
(5, 'تيغرغار', 'Tigherghar'),
(5, 'تيمقاد', 'Timgad'),
(5, 'ثنية العابد', 'Teniet El Abed'),
(5, 'جرمة', 'Djerma'),
(5, 'حيدوسة', 'Hidoussa'),
(5, 'رأس العيون', 'Ras El Aïoun'),
(5, 'زانة البيضاء', 'Zana El Beïda'),
(5, 'سريانة', 'Seriana'),
(5, 'سفيان', 'Sefiane'),
(5, 'شير', 'Chir'),
(5, 'عين التوتة', 'Aïn Touta'),
(5, 'عين جاسر', 'Ain Djasser'),
(5, 'عين ياقوت', 'Ain Yagout'),
(5, 'عيون العصافير', 'Ouyoun El Assafir'),
(5, 'غسيرة', 'Ghassira'),
(5, 'فسديس', 'Fesdis'),
(5, 'فم الطوب', 'Foum Toub'),
(5, 'قصر بلزمة', 'Ksar Belezma'),
(5, 'كيمل', 'Kimmel'),
(5, 'لارباع', 'Larbaa'),
(5, 'لازرو', 'Lazrou'),
(5, 'لمسان', 'Lemsane'),
(5, 'مروانة', 'Merouana'),
(5, 'معافة', 'Maafa'),
(5, 'منعة', 'Menaa'),
(5, 'نقاوس', 'N''Gaous'),
(5, 'وادي الشعبة', 'Oued Chaaba'),
(5, 'وادي الطاقة', 'Oued Taga'),
(5, 'وادي الماء', 'Oued El Ma'),
(6, 'أدكار', 'Adekar'),
(6, 'اغرم', 'Ighram'),
(6, 'إغيل علي', 'Ighil-Ali'),
(6, 'أقبو', 'Akbou'),
(6, 'أكفادو', 'Akfadou'),
(6, 'الفلاي', 'Leflaye'),
(6, 'القصر', 'El Kseur'),
(6, 'أمالو', 'Amalou'),
(6, 'أميزور', 'Amizour'),
(6, 'أوزلاقن', 'Ouzellaguen'),
(6, 'أوقاس', 'Aokas'),
(6, 'أيت إسماعيل', 'Ait-Smail'),
(6, 'أيت رزين', 'Ait R''zine'),
(6, 'بجاية', 'Bejaia'),
(6, 'برباشة', 'Barbacha'),
(6, 'بني جليل', 'Beni Djellil'),
(6, 'بني كسيلة', 'Beni K''sila'),
(6, 'بني معوش', 'Benimaouche'),
(6, 'بني مليكش', 'Beni-Mallikeche'),
(6, 'بو جليل', 'Boudjellil'),
(6, 'بوحمزة', 'Bouhamza'),
(6, 'بوخليفة', 'Boukhelifa'),
(6, 'تازمالت', 'Tazmalt'),
(6, 'تاسكريوت', 'Taskriout'),
(6, 'تالة حمزة', 'Tala Hamza'),
(6, 'تامريجت', 'Tamridjet'),
(6, 'تامقرة', 'Tamokra'),
(6, 'تاوريرت إغيل', 'Taourit Ighil'),
(6, 'توجة', 'Toudja'),
(6, 'تيزي نبربر', 'Tizi-N''berber'),
(6, 'تيشي', 'Tichy'),
(6, 'تيفرة', 'Tifra'),
(6, 'تيمزريت', 'Timezrit'),
(6, 'تينبدار', 'Tinebdar'),
(6, 'خراطة', 'Kherrata'),
(6, 'درقينة', 'Darguina'),
(6, 'ذراع القايد', 'Dra El Caid'),
(6, 'سمعون', 'Smaoun'),
(6, 'سوق الاثنين', 'Souk El Tenine'),
(6, 'سوق اوفلا', 'Souk Oufella'),
(6, 'سيدي عياد', 'Sidi Ayad'),
(6, 'سيدي عيش', 'Sidi-Aich'),
(6, 'شلاطة', 'Chellata'),
(6, 'شميني', 'Chemini'),
(6, 'صدوق', 'Seddouk'),
(6, 'طيبان', 'Tibane'),
(6, 'فرعون', 'Feraoun'),
(6, 'فناية الماثن', 'Fenaia Il Maten'),
(6, 'كنديرة', 'Kendira'),
(6, 'مالبو', 'Melbou'),
(6, 'مسيسنة', 'M''cisna'),
(6, 'وادي غير', 'Oued Ghir'),
(7, 'الحاجب', 'El Hadjeb'),
(7, 'الحوش', 'El Haouch'),
(7, 'الغروس', 'El Ghrous'),
(7, 'الفيض', 'El Feïdh'),
(7, 'المزيرعة', 'Meziraa'),
(7, 'أمخادمة', 'Mekhadma'),
(7, 'أمليلي', 'M''Lili'),
(7, 'أورلال', 'Ourlal'),
(7, 'أوماش', 'Oumache'),
(7, 'برج بن عزوز', 'Bordj Ben Azzouz'),
(7, 'بسكرة', 'Biskra'),
(7, 'بوشقرون', 'Bouchagroun'),
(7, 'خنقة سيدي ناجي', 'Khangat Sidi Nadji'),
(7, 'زريبة الوادي', 'Zeribet El Oued'),
(7, 'سيدي عقبة', 'Sidi Okba'),
(7, 'شتمة', 'Chetma'),
(7, 'طولقة', 'Tolga'),
(7, 'عين الناقة', 'Aïn Naga'),
(7, 'فوغالة', 'Foughala'),
(7, 'ليشانة', 'Lichana'),
(7, 'ليوة', 'Lioua'),
(7, 'مشونش', 'M''Chounèche'),
(8, 'العبادلة', 'Abadla'),
(8, 'القنادسة', 'Kenadsa'),
(8, 'المريجة', 'Meridja'),
(8, 'بشار', 'Bechar'),
(8, 'بني ونيف', 'Beni-Ounif'),
(8, 'بوكايس', 'Boukais'),
(8, 'تاغيت', 'Taghit'),
(8, 'عرق فراج', 'Erg-Ferradj'),
(8, 'لحمر', 'Lahmar'),
(8, 'مشرع هواري بومدين', 'Machraa-Houari-Boumediene'),
(8, 'موغل', 'Mogheul'),
(9, 'الأربعاء', 'Larbaa'),
(9, 'البليدة', 'Blida'),
(9, 'الشبلي', 'Chebli'),
(9, 'الشريعة', 'Chrea'),
(9, 'الشفة', 'Chiffa'),
(9, 'الصومعة', 'Soumaa'),
(9, 'العفرون', 'El-Affroun'),
(9, 'اولاد سلامة', 'Ouled Slama'),
(9, 'أولاد يعيش', 'Ouled Yaich'),
(9, 'بن خليل', 'Benkhelil'),
(9, 'بني تامو', 'Beni-Tamou'),
(9, 'بني مراد', 'Beni Mered'),
(9, 'بوعرفة', 'Bouarfa'),
(9, 'بوعينان', 'Bouinan'),
(9, 'بوفاريك', 'Boufarik'),
(9, 'بوقرة', 'Bougara'),
(9, 'جبابرة', 'Djebabra'),
(9, 'حمام ملوان', 'Hammam Elouane'),
(9, 'صوحان', 'Souhane'),
(9, 'عين الرمانة', 'Ain Romana'),
(9, 'قرواو', 'Guerrouaou'),
(9, 'مفتاح', 'Meftah'),
(9, 'موزاية', 'Mouzaia'),
(9, 'وادي العلايق', 'Oued El Alleug'),
(9, 'وادي جر', 'Oued Djer'),
(10, 'آث منصور', 'Ath Mansour'),
(10, 'أعمر', 'Aomar'),
(10, 'أغبالو', 'Aghbalou'),
(10, 'الأخضرية', 'Lakhdaria'),
(10, 'الأسنام', 'El Asnam'),
(10, 'البويرة', 'Bouira'),
(10, 'الحاكمية', 'El-Hakimia'),
(10, 'الحجرة الزرقاء', 'Hadjera Zerga'),
(10, 'الخبوزية', 'El Khabouzia'),
(10, 'الدشمية', 'Dechmia'),
(10, 'العجيبة', 'El Adjiba'),
(10, 'المعمورة', 'Maamora'),
(10, 'المقراني', 'El-Mokrani'),
(10, 'الهاشمية', 'El Hachimia'),
(10, 'أمشدالة', 'M Chedallah'),
(10, 'أهل القصر', 'Ahl El Ksar'),
(10, 'أولاد راشد', 'Ouled Rached'),
(10, 'أيت لعزيز', 'Ait Laaziz'),
(10, 'بئر غبالو', 'Bir Ghbalou'),
(10, 'برج أوخريص', 'Bordj Okhriss'),
(10, 'بشلول', 'Bechloul'),
(10, 'بودربالة', 'Bouderbala'),
(10, 'بوكرم', 'Boukram'),
(10, 'تاغزوت', 'Taghzout'),
(10, 'تاقديت', 'Taguedite'),
(10, 'جباحية', 'Djebahia'),
(10, 'حنيف', 'Hanif'),
(10, 'حيزر', 'Haizer'),
(10, 'ديرة', 'Dirah'),
(10, 'روراوة', 'Raouraoua'),
(10, 'ريدان', 'Ridane'),
(10, 'زبربر', 'Z''barbar'),
(10, 'سحاريج', 'Saharidj'),
(10, 'سور الغزلان', 'Sour El Ghozlane'),
(10, 'سوق الخميس', 'Souk El Khemis'),
(10, 'شرفة', 'Chorfa'),
(10, 'عين الترك', 'Ain Turk'),
(10, 'عين الحجر', 'Ain El Hadjar'),
(10, 'عين العلوي', 'Ain Laloui'),
(10, 'عين بسام', 'Ain-Bessem'),
(10, 'قادرية', 'Kadiria'),
(10, 'قرومة', 'Guerrouma'),
(10, 'مزدور', 'Mezdour'),
(10, 'معلة', 'Maala'),
(10, 'وادي البردي', 'Oued El Berdi'),
(11, 'ابلسة', 'Abelsa'),
(11, 'أدلس', 'Idles'),
(11, 'تاظروك', 'Tazrouk'),
(11, 'تمنراست', 'Tamanrasset'),
(11, 'عين امقل', 'Ain Amguel'),
(12, 'الحمامات', 'Hammamet'),
(12, 'الحويجبات', 'Lahouidjbet'),
(12, 'السطح قنتيس', 'Stah Guentis'),
(12, 'الشريعة', 'Cheria'),
(12, 'العقلة', 'El Ogla'),
(12, 'العوينات', 'El Aouinet'),
(12, 'الكويف', 'El Kouif'),
(12, 'الماء الأبيض', 'El Ma Labiod'),
(12, 'المريج', 'El Meridj'),
(12, 'المزرعة', 'El Mezeraa'),
(12, 'الونزة', 'Ouenza'),
(12, 'أم علي', 'Oum Ali'),
(12, 'بئر الذهب', 'Bir Dheheb'),
(12, 'بئر مقدم', 'Bir Mokkadem'),
(12, 'بجن', 'Bedjene'),
(12, 'بكارية', 'Bekkaria'),
(12, 'بوخضرة', 'Boukhadra'),
(12, 'بولحاف الدير', 'Boulhaf Dyr'),
(12, 'تبسة', 'Tébessa'),
(12, 'ثليجان', 'Thlidjene'),
(12, 'صفصاف الوسرى', 'Safsaf El Ouesra'),
(12, 'عين الزرقاء', 'Ain Zerga'),
(12, 'قريقر', 'Gourrigueur'),
(12, 'مرسط', 'Morsott'),
(13, 'الحناية', 'Hennaya'),
(13, 'الرمشي', 'Remchi'),
(13, 'السبعة شيوخ', 'Sebaa Chioukh'),
(13, 'السواحلية', 'Souahlia'),
(13, 'السواني', 'Souani'),
(13, 'العين الكبيرة', 'Ain Kebira'),
(13, 'الغزوات', 'Ghazaouet'),
(13, 'الفحول', 'El Fehoul'),
(13, 'المنصورة', 'Mansourah'),
(13, 'أولاد رياح', 'Ouled Riyah'),
(13, 'أولاد ميمون', 'Ouled Mimoun'),
(13, 'باب العسة', 'Bab El Assa'),
(13, 'بن سكران', 'Bensekrane'),
(13, 'بني بحدل', 'Béni Bahdel'),
(13, 'بني بوسعيد', 'Béni Boussaïd'),
(13, 'بني خلاد', 'Béni Khellad'),
(13, 'بني سنوس', 'Béni Snous'),
(13, 'بني صميل', 'Béni Semiel'),
(13, 'بني مستر', 'Béni Mester'),
(13, 'بني ورسوس', 'Béni Ouarsous'),
(13, 'بوحلو', 'Bouhlou'),
(13, 'تلمسان', 'Tlemcen'),
(13, 'تيانت', 'Tianet'),
(13, 'تيرني بني هديل', 'Tirni Béni Hediel'),
(13, 'جبالة', 'Djebala'),
(13, 'حمام بوغرارة', 'Hammam Boughrara'),
(13, 'حنين', 'Honaïne'),
(13, 'دار يغمراسن', 'Dar Yaghmouracène'),
(13, 'زناتة', 'Zenata'),
(13, 'سبدو', 'Sebdou'),
(13, 'سوق الثلاثاء', 'Souk Thlata'),
(13, 'سيدي العبدلي', 'Sidi Abdelli'),
(13, 'سيدي مجاهد', 'Sidi Medjahed'),
(13, 'شتوان', 'Chetouane'),
(13, 'صبرة', 'Sabra'),
(13, 'عمير', 'Amieur'),
(13, 'عين الغرابة', 'Aïn Ghoraba'),
(13, 'عين النحالة', 'Ain Nehala'),
(13, 'عين تالوت', 'Aïn Tallout'),
(13, 'عين فتاح', 'Aïn Fetah'),
(13, 'عين فزة', 'Ain Fezza'),
(13, 'عين يوسف', 'Ain Youcef'),
(13, 'فلاوسن', 'Fellaoucène'),
(13, 'لعزايل', 'Azaïls'),
(13, 'مرسى بن مهيدي', 'Marsa Ben M''Hidi'),
(13, 'مسيردة الفواقة', 'Msirda Fouaga'),
(13, 'مغنية', 'Maghnia'),
(13, 'ندرومة', 'Nédroma'),
(13, 'وادي الأخضر', 'Oued Lakhdar'),
(14, 'الدحموني', 'Dahmouni'),
(14, 'الرحوية', 'Rahouia'),
(14, 'السبت', 'Sebt'),
(14, 'السوقر', 'Sougueur'),
(14, 'الفايجة', 'Faïdja'),
(14, 'الناظورة', 'Nadorah'),
(14, 'النعيمة', 'Naïma'),
(14, 'تاقدمت', 'Tagdemt'),
(14, 'تخمارت', 'Takhemaret'),
(14, 'توسنينة', 'Tousnina'),
(14, 'تيارت', 'Tiaret'),
(14, 'تيدة', 'Tidda'),
(14, 'جبيلة الرصفاء', 'Djebilet Rosfa'),
(14, 'جيلالي بن عمار', 'Djileli Ben Amar'),
(14, 'سبعين', 'Sebaïne'),
(14, 'سيدي بختي', 'Sidi Bakhti'),
(14, 'سيدي حسني', 'Sidi Hosni'),
(14, 'سيدي عبد الرحمان', 'Sidi Abderrahmane'),
(14, 'سيدي عبد الغني', 'Sidi Abdelghani'),
(14, 'سيدي علي ملال', 'Sidi Ali Mellal'),
(14, 'شحيمة', 'Chehaïma'),
(14, 'عين الحديد', 'Aïn El Hadid'),
(14, 'عين الذهب', 'Aïn Deheb'),
(14, 'عين بوشقيف', 'Aïn Bouchekif'),
(14, 'عين دزاريت', 'Aïn Dzarit'),
(14, 'عين كرمس', 'Aïn Kermes'),
(14, 'فرندة', 'Frenda'),
(14, 'قرطوفة', 'Guertoufa'),
(14, 'مادنة', 'Madna'),
(14, 'مدروسة', 'Medroussa'),
(14, 'مدريسة', 'Médrissa'),
(14, 'مشرع الصفا', 'Mechraa Sfa'),
(14, 'مغيلة', 'Meghila'),
(14, 'ملاكو', 'Mellakou'),
(14, 'مهدية', 'Mahdia'),
(14, 'وادي ليلي', 'Oued Lili'),
(15, 'إبودرارن', 'Iboudrarene'),
(15, 'أبي يوسف', 'Abi-Youcef'),
(15, 'أزفون', 'Azeffoun'),
(15, 'أسي يوسف', 'Assi-Youcef'),
(15, 'إعكورن', 'Yakourene'),
(15, 'أغريب', 'Aghribs'),
(15, 'إفرحونان', 'Iferhounene'),
(15, 'إفليسن', 'Iflissen'),
(15, 'اقبيل', 'Akbil'),
(15, 'أقرو', 'Akerrou'),
(15, 'أقني قغران', 'Agouni-Gueghrane'),
(15, 'الأربعاء ناث إيراثن', 'Larbaa Nath Irathen'),
(15, 'إمسوحال', 'Imsouhal'),
(15, 'أيت أومالو', 'Ait-Oumalou'),
(15, 'أيت بوادو', 'Ait Bouaddou'),
(15, 'أيت بومهدي', 'Ait Boumahdi'),
(15, 'أيت تودرت', 'Ait-Toudert'),
(15, 'أيت خليلي', 'Ait Khellili'),
(15, 'أيت شافع', 'Ait-Chafaa'),
(15, 'أيت عقواشة', 'Ait Aggouacha'),
(15, 'أيت عيسى ميمون', 'Ait-Aissa-Mimoun'),
(15, 'أيت محمود', 'Ait-Mahmoud'),
(15, 'أيت يحي موسى', 'Ait Yahia Moussa'),
(15, 'أيت يحيى', 'Ait-Yahia'),
(15, 'إيجار', 'Idjeur'),
(15, 'إيرجن', 'Irdjen'),
(15, 'إيفيغاء', 'Ifigha'),
(15, 'إيلولة أومالو', 'Illoula Oumalou'),
(15, 'إيليلتن', 'Illilten'),
(15, 'بني دوالة', 'Beni-Douala'),
(15, 'بني زمنزار', 'Beni Zmenzer'),
(15, 'بني زيكي', 'Beni-Zikki'),
(15, 'بني عيسي', 'Beni-Aissi'),
(15, 'بني يني', 'Beni-Yenni'),
(15, 'بوجيمة', 'Boudjima'),
(15, 'بوزقن', 'Bouzeguene'),
(15, 'بوغني', 'Boghni'),
(15, 'بونوح', 'Bounouh'),
(15, 'تادمايت', 'Tadmait'),
(15, 'تيرمتين', 'Tirmitine'),
(15, 'تيزي راشد', 'Tizi-Rached'),
(15, 'تيزي غنيف', 'Tizi-Gheniff'),
(15, 'تيزي نثلاثة', 'Tizi N''tleta'),
(15, 'تيزي وزو', 'Tizi-Ouzou'),
(15, 'تيقزيرت', 'Tigzirt'),
(15, 'تيميزار', 'Timizart'),
(15, 'ذراع الميزان', 'Draa-El-Mizan'),
(15, 'ذراع بن خدة', 'Draa-Ben-Khedda'),
(15, 'زكري', 'Zekri'),
(15, 'سوق الاثنين', 'Souk-El-Tenine'),
(15, 'سيدي نعمان', 'Sidi Namane'),
(15, 'صوامع', 'Souama'),
(15, 'عزازقة', 'Azazga'),
(15, 'عين الحمام', 'Ain-El-Hammam'),
(15, 'عين الزاوية', 'Ain-Zaouia'),
(15, 'فريحة', 'Freha'),
(15, 'فريقات', 'Frikat'),
(15, 'ماكودة', 'Makouda'),
(15, 'مشطراس', 'Mechtras'),
(15, 'معاتقة', 'Maatkas'),
(15, 'مقلع', 'Mekla'),
(15, 'مكيرة', 'M''kira'),
(15, 'ميزرانة', 'Mizrana'),
(15, 'واسيف', 'Ouacif'),
(15, 'واضية', 'Ouadhias'),
(15, 'واقنون', 'Ouaguenoun'),
(15, 'يطافن', 'Yatafene'),
(16, 'ابن عكنون', 'Ben Aknoun'),
(16, 'الابيار', 'El Biar'),
(16, 'الجزائر الوسطى', 'Alger Centre'),
(16, 'الحراش', 'El Harrach'),
(16, 'الحمامات', 'Hammamet'),
(16, 'الخرايسية', 'Khraissia'),
(16, 'الدار البيضاء', 'Dar El Beida'),
(16, 'الدرارية', 'Draria'),
(16, 'الدويرة', 'Douira'),
(16, 'الرايس حميدو', 'Rais Hamidou'),
(16, 'الرحمانية', 'Rahmania'),
(16, 'الرويبة', 'Rouiba'),
(16, 'السحاولة', 'Sehaoula'),
(16, 'الشراقة', 'Cheraga'),
(16, 'العاشور', 'El Achour'),
(16, 'القبة', 'Kouba'),
(16, 'القصبة', 'Casbah'),
(16, 'الكاليتوس', 'Les Eucalyptus'),
(16, 'المحمدية', 'Mohammadia'),
(16, 'المدنية', 'El Madania'),
(16, 'المرادية', 'El Mouradia'),
(16, 'المرسى', 'El Marsa'),
(16, 'المعالمة', 'Maalma'),
(16, 'المغارية', 'El Magharia'),
(16, 'اولاد شبل', 'Ouled Chebel'),
(16, 'اولاد فايت', 'Ouled Fayet'),
(16, 'باب الزوار', 'Bab Ezzouar'),
(16, 'باب الوادي', 'Bab El Oued'),
(16, 'بابا حسن', 'Baba Hassen'),
(16, 'بئر توتة', 'Bir Touta'),
(16, 'بئر خادم', 'Birkhadem'),
(16, 'بئر مراد رايس', 'Bir Mourad Rais'),
(16, 'باش جراح', 'Bachedjerah'),
(16, 'براقي', 'Baraki'),
(16, 'برج البحري', 'Bordj El Bahri'),
(16, 'برج الكيفان', 'Bordj El Kiffan'),
(16, 'بني مسوس', 'Beni Messous'),
(16, 'بوروبة', 'Bourouba'),
(16, 'بوزريعة', 'Bouzareah'),
(16, 'بولوغين بن زيري', 'Bologhine Ibnou Ziri'),
(16, 'تسالة المرجة', 'Tessala El Merdja'),
(16, 'جسر قسنطينة', 'Djasr Kasentina'),
(16, 'حسين داي', 'Hussein Dey'),
(16, 'حيدرة', 'Hydra'),
(16, 'دالي ابراهيم', 'Dely Ibrahim'),
(16, 'رغاية', 'Reghaia'),
(16, 'زرالدة', 'Zeralda'),
(16, 'سطاوالي', 'Staoueli'),
(16, 'سويدانية', 'Souidania'),
(16, 'سيدي امحمد', 'Sidi M''hamed'),
(16, 'سيدي موسى', 'Sidi Moussa'),
(16, 'عين بنيان', 'Ain Benian'),
(16, 'عين طاية', 'Ain Taya'),
(16, 'محمد بلوزداد', 'Mohamed Belouzdad'),
(16, 'هراوة', 'Herraoua'),
(16, 'وادي السمار', 'Oued Smar'),
(16, 'وادي قريش', 'Oued Koriche'),
(17, 'الإدريسية', 'El Idrissia'),
(17, 'الجلفة', 'Djelfa'),
(17, 'الدويس', 'Douis'),
(17, 'الشارف', 'Charef'),
(17, 'القديد', 'El Gueddid'),
(17, 'المجبارة', 'Moudjbara'),
(17, 'المليليحة', 'M''Liliha'),
(17, 'بن يعقوب', 'Ben Yaagoub'),
(17, 'تعظميت', 'Tadmit'),
(17, 'حاسي العش', 'Hassi El Euch'),
(17, 'حاسي بحبح', 'Hassi Bahbah'),
(17, 'دار الشيوخ', 'Dar Chioukh'),
(17, 'زعفران', 'Zaafrane'),
(17, 'زكار', 'Zaccar'),
(17, 'سيدي بايزيد', 'Sidi Baïzid'),
(17, 'عين الإبل', 'Aïn El Ibel'),
(17, 'عين الشهداء', 'Aïn Chouhada'),
(17, 'عين معبد', 'Aïn Maabed'),
(18, 'أراقن سويسي', 'Erraguene Souissi'),
(18, 'الامير عبد القادر', 'Emir Abdelkader'),
(18, 'الجمعة بني حبيبي', 'Djemaa Beni Habibi'),
(18, 'السطارة', 'Settara'),
(18, 'الشحنة', 'Chahna'),
(18, 'الشقفة', 'Chekfa'),
(18, 'الطاهير', 'Taher'),
(18, 'العنصر', 'El Ancer'),
(18, 'العوانة', 'El Aouana'),
(18, 'القنار نشفي', 'El Kennar Nouchfi'),
(18, 'الميلية', 'El Milia'),
(18, 'أولاد رابح', 'Ouled Rabah'),
(18, 'أولاد يحيى خدروش', 'Ouled Yahia Khadrouch'),
(18, 'برج الطهر', 'Bordj T''har'),
(18, 'بودريعة بني ياجيس', 'Boudria Beniyadjis'),
(18, 'بوراوي بلهادف', 'Bouraoui Belhadef'),
(18, 'بوسيف أولاد عسكر', 'Boussif Ouled Askeur'),
(18, 'تاكسنة', 'Texenna'),
(18, 'جيجل', 'Jijel'),
(18, 'جيملة', 'Djimla'),
(18, 'خيري واد عجول', 'Khiri Oued Adjoul'),
(18, 'زيامة منصورية', 'Ziama Mansouriah'),
(18, 'سلمى بن زيادة', 'Selma Benziada'),
(18, 'سيدي عبد العزيز', 'Sidi Abdelaziz'),
(18, 'سيدي معروف', 'Sidi Marouf'),
(18, 'غبالة', 'Ghebala'),
(18, 'قاوس', 'Kaous'),
(18, 'وجانة', 'Oudjana'),
(19, 'التلة', 'Tella'),
(19, 'الحامة', 'Hamma'),
(19, 'الدهامشة', 'Dehamcha'),
(19, 'الرصفة', 'Rosfa'),
(19, 'الطاية', 'Taya'),
(19, 'العلمة', 'El Eulma'),
(19, 'الولجة', 'El-Ouldja'),
(19, 'أوريسيا', 'El Ouricia'),
(19, 'أولاد تبان', 'Ouled Tebben'),
(19, 'أولاد سي أحمد', 'Ouled Si Ahmed'),
(19, 'أولاد صابر', 'Ouled Sabor'),
(19, 'أولاد عدوان', 'Ouled Addouane'),
(19, 'ايت تيزي', 'Ait-Tizi'),
(19, 'أيت نوال مزادة', 'Ait Naoual Mezada'),
(19, 'بابور', 'Babor'),
(19, 'بئر العرش', 'Bir-El-Arch'),
(19, 'بئر حدادة', 'Bir Haddada'),
(19, 'بازر سكرة', 'Bazer-Sakra'),
(19, 'بلاعة', 'Bellaa'),
(19, 'بني شبانة', 'Beni Chebana'),
(19, 'بني عزيز', 'Beni-Aziz'),
(19, 'بني فودة', 'Beni Fouda'),
(19, 'بني موحلي', 'Beni-Mouhli'),
(19, 'بني ورتيلان', 'Beni Ourtilane'),
(19, 'بني وسين', 'Beni Oussine'),
(19, 'بوسلام', 'Bousselam'),
(19, 'بوطالب', 'Boutaleb'),
(19, 'بوعنداس', 'Bouandas'),
(19, 'بوقاعة', 'Bougaa'),
(19, 'بيضاء برج', 'Beidha Bordj'),
(19, 'تاشودة', 'Tachouda'),
(19, 'تالة إيفاسن', 'Tala-Ifacene'),
(19, 'تيزي نبشار', 'Tizi N''bechar'),
(19, 'جميلة', 'Djemila'),
(19, 'حربيل', 'Harbil'),
(19, 'حمام السخنة', 'Hamam Soukhna'),
(19, 'حمام قرقور', 'Hammam Guergour'),
(19, 'ذراع قبيلة', 'Draa-Kebila'),
(19, 'سرج الغول', 'Serdj-El-Ghoul'),
(19, 'سطيف', 'Setif'),
(19, 'صالح باي', 'Salah Bey'),
(19, 'عموشة', 'Amoucha'),
(19, 'عين أرنات', 'Ain Arnat'),
(19, 'عين أزال', 'Ain Azel'),
(19, 'عين الحجر', 'Ain Lahdjar'),
(19, 'عين الروى', 'Ain-Roua'),
(19, 'عين السبت', 'Ain-Sebt'),
(19, 'عين الكبيرة', 'Ain El Kebira'),
(19, 'عين عباسة', 'Ain Abessa'),
(19, 'عين لقراج', 'Ain-Legradj'),
(19, 'عين ولمان', 'Ain Oulmene'),
(19, 'قجال', 'Guidjel'),
(19, 'قصر الابطال', 'Kasr El Abtal'),
(19, 'قلال', 'Guellal'),
(19, 'قلتة زرقاء', 'Guelta Zerka'),
(19, 'قنزات', 'Guenzet'),
(19, 'ماوكلان', 'Maouaklane'),
(19, 'مزلوق', 'Mezloug'),
(19, 'معاوية', 'Maaouia'),
(19, 'واد البارد', 'Oued El Bared'),
(20, 'الحساسنة', 'El Hassasna'),
(20, 'المعمورة', 'Maamora'),
(20, 'أولاد إبراهيم', 'Ouled Brahim'),
(20, 'أولاد خالد', 'Ouled Khaled'),
(20, 'تيرسين', 'Tircine'),
(20, 'دوي ثابت', 'Doui Thabet'),
(20, 'سعيدة', 'Saida'),
(20, 'سيدي احمد', 'Sidi Ahmed'),
(20, 'سيدي بوبكر', 'Sidi Boubekeur'),
(20, 'سيدي عمر', 'Sidi Amar'),
(20, 'عين الحجر', 'Ain El Hadjar'),
(20, 'عين السخونة', 'Ain Sekhouna'),
(20, 'عين السلطان', 'Ain Soltane'),
(20, 'مولاي العربي', 'Moulay Larbi'),
(20, 'هونت', 'Hounet'),
(20, 'يوب', 'Youb'),
(21, 'الحدائق', 'El Hadaiek'),
(21, 'الحروش', 'El Arrouch'),
(21, 'الزيتونة', 'Zitouna'),
(21, 'السبت', 'Es Sebt'),
(21, 'الشرايع', 'Cheraia'),
(21, 'الغدير', 'El Ghedir'),
(21, 'القل', 'Collo'),
(21, 'الكركرة', 'Kerkara'),
(21, 'المرسى', 'El Marsa'),
(21, 'الولجة بولبلوط', 'Ouldja Boulbalout'),
(21, 'أم الطوب', 'Oum Toub'),
(21, 'أولاد حبابة', 'Ouled Habbaba'),
(21, 'أولاد عطية', 'Ouled Attia'),
(21, 'بكوش لخضر', 'Bekkouche Lakhdar'),
(21, 'بن عزوز', 'Ben Azzouz'),
(21, 'بني بشير', 'Beni Bechir'),
(21, 'بني زيد', 'Beni Zid'),
(21, 'بني ولبان', 'Beni Oulbane'),
(21, 'بوشطاطة', 'Bouchetata'),
(21, 'بين الويدان', 'Bin El Ouiden'),
(21, 'تمالوس', 'Tamalous'),
(21, 'جندل سعدي محمد', 'Djendel Saadi Mohamed'),
(21, 'حمادي كرومة', 'Hammadi Krouma'),
(21, 'خناق مايو', 'Khenag Maoune'),
(21, 'رمضان جمال', 'Ramdane Djamel'),
(21, 'زردازة', 'Zerdezas'),
(21, 'سكيكدة', 'Skikda'),
(21, 'سيدي مزغيش', 'Sidi Mezghiche'),
(21, 'صالح بو الشعور', 'Salah Bouchaour'),
(21, 'عزابة', 'Azzaba'),
(21, 'عين بوزيان', 'Ain Bouziane'),
(21, 'عين زويت', 'Ain Zouit'),
(21, 'عين شرشار', 'Ain Charchar'),
(21, 'عين قشرة', 'Ain Kechra'),
(21, 'فلفلة', 'Filfila'),
(21, 'قنواع', 'Kanoua'),
(21, 'مجاز الدشيش', 'Emjez Edchich'),
(21, 'وادي الزهور', 'Oued Zhour'),
(22, 'الحصيبة', 'El Hacaiba'),
(22, 'السهالة الثورة', 'Sehala Thaoura'),
(22, 'الضاية', 'Dhaya'),
(22, 'العمارنة', 'Amarnas'),
(22, 'بئر الحمام', 'Bir El Hammam'),
(22, 'بضرابين المقراني', 'Bedrabine El Mokrani'),
(22, 'بلعربي', 'Belarbi'),
(22, 'بن باديس', 'Ben Badis'),
(22, 'بن عشيبة شلية', 'Benachiba Chelia'),
(22, 'بوجبهة البرج', 'Boudjebaa El Bordj'),
(22, 'بوخنفيس', 'Boukhanefis'),
(22, 'تاودموت', 'Taoudmout'),
(22, 'تسالة', 'Tessala'),
(22, 'تغاليمت', 'Teghalimet'),
(22, 'تفسور', 'Tefessour'),
(22, 'تلاغ', 'Telagh'),
(22, 'تلموني', 'Tilmouni'),
(22, 'تنيرة', 'Tenira'),
(22, 'حاسي دحو', 'Hassi Dahou'),
(22, 'حاسي زهانة', 'Hassi Zahana'),
(22, 'راس الماء', 'Ras El Ma'),
(22, 'رجم دموش', 'Redjem Demouche'),
(22, 'زروالة', 'Zerouala'),
(22, 'سفيزف', 'Sfisef'),
(22, 'سيدي ابراهيم', 'Sidi Brahim'),
(22, 'سيدي بلعباس', 'Sidi Bel-Abbes'),
(22, 'سيدي حمادوش', 'Sidi Hamadouche'),
(22, 'سيدي خالد', 'Sidi Khaled'),
(22, 'سيدي دحو الزاير', 'Sidi Dahou Zairs'),
(22, 'سيدي شعيب', 'Sidi Chaib'),
(22, 'سيدي علي بن يوب', 'Sidi Ali Benyoub'),
(22, 'سيدي علي بوسيدي', 'Sidi Ali Boussidi'),
(22, 'سيدي لحسن', 'Sidi Lahcene'),
(22, 'سيدي يعقوب', 'Sidi Yacoub'),
(22, 'شيطوان البلايلة', 'Chetouane Belaila'),
(22, 'طابية', 'Tabia'),
(22, 'عين أدن', 'Ain- Adden'),
(22, 'عين البرد', 'Ain El Berd'),
(22, 'عين الثريد', 'Ain Thrid'),
(22, 'عين تندمين', 'Ain Tindamine'),
(22, 'عين قادة', 'Ain Kada'),
(22, 'لمطار', 'Lamtar'),
(22, 'مرحوم', 'Marhoum'),
(22, 'مرين', 'Merine'),
(22, 'مزاورو', 'Mezaourou'),
(22, 'مسيد', 'M''cid'),
(22, 'مصطفى بن ابراهيم', 'Mostefa Ben Brahim'),
(22, 'مكدرة', 'Makedra'),
(22, 'مولاي سليسن', 'Moulay Slissen'),
(22, 'وادي السبع', 'Oued Sebaa'),
(22, 'وادي تاوريرة', 'Oued Taourira'),
(22, 'وادي سفيون', 'Oued Sefioun'),
(23, 'البوني', 'El Bouni'),
(23, 'التريعات', 'Treat'),
(23, 'الحجار', 'El Hadjar'),
(23, 'الشرفة', 'Cheurfa'),
(23, 'العلمة', 'El Eulma'),
(23, 'برحال', 'Berrahal'),
(23, 'سرايدي', 'Seraidi'),
(23, 'سيدي عمار', 'Sidi Amar'),
(23, 'شطايبي', 'Chetaibi'),
(23, 'عنابة', 'Annaba'),
(23, 'عين الباردة', 'Ain El Berda'),
(23, 'واد العنب', 'Oued El Aneb'),
(24, 'الدهوارة', 'Dahouara'),
(24, 'الركنية', 'Roknia'),
(24, 'الفجوج', 'El Fedjoudj'),
(24, 'برج صباط', 'Bordj Sabath'),
(24, 'بلخير', 'Belkheir'),
(24, 'بن جراح', 'Bendjarah'),
(24, 'بني مزلين', 'Beni Mezline'),
(24, 'بوحشانة', 'Bou Hachana'),
(24, 'بوحمدان', 'Bou Hamdane'),
(24, 'بوشقوف', 'Bouchegouf'),
(24, 'بوعاتي محمود', 'Bouati Mahmoud'),
(24, 'بومهرة أحمد', 'Boumahra Ahmed'),
(24, 'تاملوكة', 'Tamlouka'),
(24, 'جبالة الخميسي', 'Djeballah Khemissi'),
(24, 'حمام النبايل', 'Hammam N''bail'),
(24, 'حمام دباغ', 'Hammam Debagh'),
(24, 'رأس العقبة', 'Ras El Agba'),
(24, 'سلاوة عنونة', 'Sellaoua Announa'),
(24, 'عين العربي', 'Ain Larbi'),
(24, 'عين بن بيضاء', 'Ain Ben Beida'),
(24, 'عين رقادة', 'Ain Regada'),
(24, 'عين صندل', 'Ain Sandel'),
(24, 'عين مخلوف', 'Ain Makhlouf'),
(24, 'قالمة', 'Guelma'),
(24, 'قلعة بوصبع', 'Guelaat Bou Sbaa'),
(24, 'لخزارة', 'Khezaras'),
(24, 'مجاز الصفاء', 'Medjez Sfa'),
(24, 'مجاز عمار', 'Medjez Amar'),
(24, 'نشماية', 'Nechmaya'),
(24, 'هواري بومدين', 'Houari Boumedienne'),
(24, 'هيليوبوليس', 'Heliopolis'),
(24, 'وادي الزناتي', 'Oued Zenati'),
(24, 'وادي الشحم', 'Oued Cheham'),
(24, 'وادي فراغة', 'Oued Ferragha'),
(25, 'ابن باديس', 'Ben Badis'),
(25, 'ابن زياد', 'Ibn Ziad'),
(25, 'الخروب', 'El Khroub'),
(25, 'أولاد رحمون', 'Ouled Rahmoun'),
(25, 'بني حميدان', 'Beni Hamidane'),
(25, 'بوجريو مسعود', 'Messaoud Boudjeriou'),
(25, 'حامة بوزيان', 'Hamma Bouziane'),
(25, 'ديدوش مراد', 'Didouche Mourad'),
(25, 'زيغود يوسف', 'Zighoud Youcef'),
(25, 'عين السمارة', 'Ain Smara'),
(25, 'عين عبيد', 'Ain Abid'),
(25, 'قسنطينة', 'Constantine'),
(26, 'البرواقية', 'Berrouaghia'),
(26, 'الحمدانية', 'El Hamdania'),
(26, 'الحوضان', 'Deux Bassins'),
(26, 'الدواير', 'Eddouair'),
(26, 'الربعية', 'Rebaïa'),
(26, 'الزبيرية', 'Zoubiria'),
(26, 'السواقي', 'Souagui'),
(26, 'العزيزية', 'Al Azizia'),
(26, 'العمارية', 'El Omaria'),
(26, 'العيساوية', 'Aïssaouia'),
(26, 'القلب الكبير', 'El Guelb El Kebir'),
(26, 'المدية', 'Médéa'),
(26, 'أولاد إبراهيم', 'Ouled Brahim'),
(26, 'أولاد بوعشرة', 'Ouled Bouachra'),
(26, 'أولاد ذايد', 'Ouled Deïde'),
(26, 'بئر بن عابد', 'Bir Ben Abed'),
(26, 'بعطة', 'Baata'),
(26, 'بن شكاو', 'Benchicao'),
(26, 'بني سليمان', 'Béni Slimane'),
(26, 'بوسكن', 'Bouskène'),
(26, 'بوشراحيل', 'Bouchrahil'),
(26, 'بوعيشون', 'Bouaïchoune'),
(26, 'تابلاط', 'Tablat'),
(26, 'تمزقيدة', 'Tamezguida'),
(26, 'تيزي مهدي', 'Tizi Mahdi'),
(26, 'جواب', 'Djouab'),
(26, 'حناشة', 'Hannacha'),
(26, 'خمس جوامع', 'Khamsa Djoumaa'),
(26, 'ذراع السمار', 'Draa Essamar'),
(26, 'سدراية', 'Sedraïa'),
(26, 'سغوان', 'Seghouane'),
(26, 'سي المحجوب', 'Si Mahdjoub'),
(26, 'سيدي الربيع', 'Sidi Errabie'),
(26, 'سيدي زهار', 'Sidi Zahar'),
(26, 'سيدي زيان', 'Sidi Ziane'),
(26, 'سيدي نعمان', 'Sidi Naamane'),
(26, 'مجبر', 'Medjebar'),
(26, 'مزغنة', 'Mezghenna'),
(26, 'مغراوة', 'Meghraoua'),
(26, 'ميهوب', 'Mihoub'),
(26, 'وادي حربيل', 'Oued Harbil'),
(26, 'وامري', 'Ouamri'),
(26, 'وزرة', 'Ouzera'),
(27, 'الحسيان (بني ياحي', 'Hassiane'),
(27, 'السوافلية', 'Souaflia'),
(27, 'الطواهرية', 'Touahria'),
(27, 'أولاد بوغالم', 'Ouled Boughalem'),
(27, 'أولاد مع الله', 'Ouled-Maalah'),
(27, 'بن عبد المالك رمضان', 'Benabdelmalek Ramdane'),
(27, 'بوقيراط', 'Bouguirat'),
(27, 'تزقايت', 'Tazgait'),
(27, 'حاسي ماماش', 'Hassi Mameche'),
(27, 'حجاج', 'Hadjadj'),
(27, 'خضرة', 'Khadra'),
(27, 'خير الدين', 'Kheir-Eddine'),
(27, 'ستيدية', 'Stidia'),
(27, 'سور', 'Sour'),
(27, 'سيدي بلعطار', 'Sidi Belaattar'),
(27, 'سيدي علي', 'Sidi Ali'),
(27, 'سيدي لخضر', 'Sidi-Lakhdar'),
(27, 'سيرات', 'Sirat'),
(27, 'صفصاف', 'Safsaf'),
(27, 'صيادة', 'Sayada'),
(27, 'عشعاشة', 'Achaacha'),
(27, 'عين بودينار', 'Ain-Boudinar'),
(27, 'عين تادلس', 'Ain-Tedles'),
(27, 'عين سيدي الشريف', 'Ain-Sidi Cherif'),
(27, 'عين نويسي', 'Ain-Nouissy'),
(27, 'فرناقة', 'Fornaka'),
(27, 'ماسرة', 'Mesra'),
(27, 'مزغران', 'Mazagran'),
(27, 'مستغانم', 'Mostaganem'),
(27, 'منصورة', 'Mansourah'),
(27, 'نكمارية', 'Nekmaria'),
(27, 'وادي الخير', 'Oued El Kheir'),
(28, 'الدهاهنة', 'Dehahna'),
(28, 'السوامع', 'Souamaa'),
(28, 'الشلال', 'Chellal'),
(28, 'المسيلة', 'M''Sila'),
(28, 'المطارفة', 'M''Tarfa'),
(28, 'المعاريف', 'Maarif'),
(28, 'المعاضيد', 'Maadid'),
(28, 'أولاد دراج', 'Ouled Derradj'),
(28, 'أولاد عدي القبالة', 'Ouled Addi Guebala'),
(28, 'أولاد ماضي', 'Ouled Madhi'),
(28, 'أولاد منصور', 'Ouled Mansour'),
(28, 'برهوم', 'Berhoum'),
(28, 'بلعايبة', 'Belaïba'),
(28, 'بني يلمان', 'Béni Ilmane'),
(28, 'بوطي السايح', 'Bouti Sayah'),
(28, 'تارمونت', 'Tarmount'),
(28, 'حمام الضلعة', 'Hammam Dhalaa'),
(28, 'خطوطي سد الجير', 'Khetouti Sed El Djir'),
(28, 'سيدي عيسى', 'Sidi Aïssa'),
(28, 'سيدي هجرس', 'Sidi Hadjeres'),
(28, 'عين الحجل', 'Aïn El Hadjel'),
(28, 'عين الخضراء', 'Aïn Khadra'),
(28, 'مقرة', 'Magra'),
(28, 'ونوغة', 'Ouanougha'),
(29, 'البرج', 'El Bordj'),
(29, 'الحشم', 'El Hachem'),
(29, 'السهايلية', 'Sehailia'),
(29, 'الشرفاء', 'Chorfa'),
(29, 'العلايمية', 'Alaimia'),
(29, 'الغمري', 'El Ghomri'),
(29, 'القرط', 'El Keurt'),
(29, 'القطنة', 'El Gueitena'),
(29, 'القعدة', 'El Gaada'),
(29, 'المأمونية', 'El Mamounia'),
(29, 'المحمدية', 'Mohammadia'),
(29, 'المطمور', 'Matemore'),
(29, 'المنور', 'El Menaouer'),
(29, 'بنيان', 'Benian'),
(29, 'بوحنيفية', 'Bouhanifia'),
(29, 'بوهني', 'Bou Henni'),
(29, 'تيزي', 'Tizi'),
(29, 'تيغنيف', 'Tighennif'),
(29, 'حسين', 'Hacine'),
(29, 'خلوية', 'Khalouia'),
(29, 'رأس عين عميروش', 'Ras El Ain Amirouche'),
(29, 'زلامطة', 'Zelamta'),
(29, 'زهانة', 'Zahana'),
(29, 'سجرارة', 'Sedjerara'),
(29, 'سيدي بوسعيد', 'Sidi Boussaid'),
(29, 'سيدي عبد الجبار', 'Sidi Abdeldjebar'),
(29, 'سيدي عبد المومن', 'Sidi Abdelmoumene'),
(29, 'سيدي قادة', 'Sidi Kada'),
(29, 'سيق', 'Sig'),
(29, 'عقاز', 'Oggaz'),
(29, 'عوف', 'Aouf'),
(29, 'عين أفرص', 'Ain Frass'),
(29, 'عين فارس', 'Ain Fares'),
(29, 'عين فراح', 'Ain Ferah'),
(29, 'عين فكان', 'Ain Fekan'),
(29, 'غروس', 'Gharrous'),
(29, 'غريس', 'Ghriss'),
(29, 'فراقيق', 'Ferraguig'),
(29, 'فروحة', 'Froha'),
(29, 'قرجوم', 'Guerdjoum'),
(29, 'ماقضة', 'Makhda'),
(29, 'ماوسة', 'Maoussa'),
(29, 'معسكر', 'Mascara'),
(29, 'مقطع الدوز', 'Mocta-Douz'),
(29, 'نسمط', 'Nesmot'),
(29, 'وادي الأبطال', 'Oued El Abtal'),
(29, 'وادي التاغية', 'Oued Taria'),
(30, 'البرمة', 'El Borma'),
(30, 'الرويسات', 'Rouissat'),
(30, 'انقوسة', 'N''goussa'),
(30, 'حاسي بن عبد الله', 'Hassi Ben Abdellah'),
(30, 'حاسي مسعود', 'Hassi Messaoud'),
(30, 'سيدي خويلد', 'Sidi Khouiled'),
(30, 'عين البيضاء', 'Ain Beida'),
(30, 'ورقلة', 'Ouargla'),
(31, 'أرزيو', 'Arzew'),
(31, 'البراية', 'El Braya'),
(31, 'السانية', 'Es Senia'),
(31, 'العنصر', 'El Ancor'),
(31, 'الكرمة', 'El Kerma'),
(31, 'المرسى الكبير', 'Mers El Kebir'),
(31, 'بئر الجير', 'Bir El Djir'),
(31, 'بطيوة', 'Bethioua'),
(31, 'بن فريحة', 'Ben Freha'),
(31, 'بوتليليس', 'Boutlelis'),
(31, 'بوسفر', 'Bousfer'),
(31, 'بوفاتيس', 'Boufatis'),
(31, 'حاسي بن عقبة', 'Hassi Ben Okba'),
(31, 'حاسي بونيف', 'Hassi Bounif'),
(31, 'حاسي مفسوخ', 'Hassi Mefsoukh'),
(31, 'سيدي الشحمي', 'Sidi Chami'),
(31, 'سيدي بن يبقى', 'Sidi Ben Yebka'),
(31, 'طفراوي', 'Tafraoui'),
(31, 'عين البية', 'Ain Biya'),
(31, 'عين الترك', 'Ain Turk'),
(31, 'عين الكرمة', 'Ain Kerma'),
(31, 'قديل', 'Gdyel'),
(31, 'مرسى الحجاج', 'Marsat El Hadjadj'),
(31, 'مسرغين', 'Messerghin'),
(31, 'وادي تليلات', 'Oued Tlelat'),
(31, 'وهران', 'Oran'),
(32, 'استيتن', 'Stitten'),
(32, 'البيض', 'El Bayadh'),
(32, 'الخيثر', 'El Kheïther'),
(32, 'الشقيق', 'Cheguig'),
(32, 'الغاسول', 'Ghassoul'),
(32, 'الكاف الأحمر', 'Kef El Ahmar'),
(32, 'بريزينة', 'Brézina'),
(32, 'بوعلام', 'Boualem'),
(32, 'بوقطب', 'Bougtob'),
(32, 'توسمولين', 'Tousmouline'),
(32, 'روقاصة', 'Rogassa'),
(32, 'سيدي سليمان', 'Sidi Slimane'),
(32, 'سيدي طيفور', 'Sidi Tifour'),
(32, 'سيدي عمر', 'Sidi Amar'),
(32, 'كراكدة', 'Krakda'),
(33, 'إليزي', 'Illizi'),
(33, 'إن أمناس', 'In Amenas'),
(33, 'برج عمر إدريس', 'Bordj Omar Driss'),
(33, 'دبداب', 'Debdeb'),
(34, 'الحمادية', 'Elhammadia'),
(34, 'الرابطة', 'Rabta'),
(34, 'العش', 'El Euch'),
(34, 'العناصر', 'El Annasseur'),
(34, 'القصور', 'Ksour'),
(34, 'القلة', 'Colla'),
(34, 'الماين', 'El Main'),
(34, 'المنصورة', 'Mansoura'),
(34, 'المهير', 'El M''hir'),
(34, 'الياشير', 'El Achir'),
(34, 'أولاد أبراهم', 'Ouled Brahem'),
(34, 'أولاد دحمان', 'Ouled Dahmane'),
(34, 'أولاد سيدي ابراهيم', 'Ouled Sidi-Brahim'),
(34, 'بئر قاصد علي', 'Bir Kasdali'),
(34, 'برج الغدير', 'Bordj Ghedir'),
(34, 'برج بوعريريج', 'Bordj Bou Arreridj'),
(34, 'برج زمورة', 'Bordj Zemmoura'),
(34, 'بليمور', 'Belimour'),
(34, 'بن داود', 'Ben Daoud'),
(34, 'تسامرت', 'Tassamert'),
(34, 'تفرق', 'Tefreg'),
(34, 'تقلعيت', 'Taglait'),
(34, 'تيكستار', 'Tixter'),
(34, 'ثنية النصر', 'Teniet En Nasr'),
(34, 'جعافرة', 'Djaafra'),
(34, 'حرازة', 'Haraza'),
(34, 'حسناوة', 'Hasnaoua'),
(34, 'خليل', 'Khelil'),
(34, 'رأس الوادي', 'Ras El Oued'),
(34, 'سيدي أمبارك', 'Sidi-Embarek'),
(34, 'عين تاغروت', 'Ain Taghrout'),
(34, 'عين تسرة', 'Ain Tesra'),
(34, 'غيلاسة', 'Ghailasa'),
(34, 'مجانة', 'Medjana'),
(35, 'أعفير', 'Afir'),
(35, 'الاربعطاش', 'Larbatache'),
(35, 'الثنية', 'Thenia'),
(35, 'الخروبة', 'El Kharrouba'),
(35, 'الناصرية', 'Naciria'),
(35, 'أولاد عيسى', 'Ouled Aissa'),
(35, 'أولاد موسى', 'Ouled Moussa'),
(35, 'أولاد هداج', 'Ouled Hedadj'),
(35, 'برج منايل', 'Bordj Menaiel'),
(35, 'بغلية', 'Baghlia'),
(35, 'بن شود', 'Ben Choud'),
(35, 'بني عمران', 'Beni Amrane'),
(35, 'بودواو', 'Boudouaou'),
(35, 'بودواو البحري', 'Boudouaou El Bahri'),
(35, 'بوزقزة قدارة', 'Bouzegza Keddara'),
(35, 'بومرداس', 'Boumerdes'),
(35, 'تاورقة', 'Taourga'),
(35, 'تيجلابين', 'Tidjelabine'),
(35, 'تيمزريت', 'Timezrit'),
(35, 'جنات', 'Djinet'),
(35, 'حمادي', 'Hammedi'),
(35, 'خميس الخشنة', 'Khemis El Khechna'),
(35, 'دلس', 'Dellys'),
(35, 'زموري', 'Zemmouri'),
(35, 'سوق الحد', 'Souk El Had'),
(35, 'سي مصطفى', 'Si Mustapha'),
(35, 'سيدي داود', 'Sidi Daoud'),
(35, 'شعبة العامر', 'Chabet El Ameur'),
(35, 'عمال', 'Ammal'),
(35, 'قورصو', 'Corso'),
(35, 'لقاطة', 'Leghata'),
(35, 'يسر', 'Isser'),
(36, 'البسباس', 'Besbes'),
(36, 'الذرعان', 'Drean'),
(36, 'الزيتونة', 'Zitouna'),
(36, 'السوارخ', 'Souarekh'),
(36, 'الشافية', 'Chefia'),
(36, 'الشط', 'Echatt'),
(36, 'الطارف', 'El Tarf'),
(36, 'العيون', 'El Aioun'),
(36, 'القالة', 'El Kala'),
(36, 'بحيرة الطيور', 'Lac Des Oiseaux'),
(36, 'بريحان', 'Berrihane'),
(36, 'بن مهيدي', 'Ben M Hidi'),
(36, 'بوثلجة', 'Bouteldja'),
(36, 'بوحجار', 'Bouhadjar'),
(36, 'بوقوس', 'Bougous'),
(36, 'حمام بني صالح', 'Hammam Beni Salah'),
(36, 'رمل السوق', 'Raml Souk'),
(36, 'زريزر', 'Zerizer'),
(36, 'شبيطة مختار', 'Chebaita Mokhtar'),
(36, 'شحاني', 'Chihani'),
(36, 'عصفور', 'Asfour'),
(36, 'عين العسل', 'Ain El Assel'),
(36, 'عين الكرمة', 'Ain Kerma'),
(36, 'وادي الزيتون', 'Oued Zitoun'),
(37, 'أم العسل', 'Oum El Assel'),
(37, 'تندوف', 'Tindouf'),
(38, 'الأربعاء', 'Larbaa'),
(38, 'الأزهرية', 'Lazharia'),
(38, 'العيون', 'Layoune'),
(38, 'المعاصم', 'Maacem'),
(38, 'الملعب', 'Melaab'),
(38, 'اليوسفية', 'Youssoufia'),
(38, 'أولاد بسام', 'Ouled Bessam'),
(38, 'برج الأمير عبد القادر', 'Bordj El Emir Abdelkader'),
(38, 'برج بونعامة', 'Bordj Bounaama'),
(38, 'بني شعيب', 'Beni Chaib'),
(38, 'بني لحسن', 'Beni Lahcene'),
(38, 'بوقائد', 'Boucaid'),
(38, 'تملاحت', 'Tamellahet'),
(38, 'تيسمسيلت', 'Tissemsilt'),
(38, 'ثنية الاحد', 'Theniet El Had'),
(38, 'خميستي', 'Khemisti'),
(38, 'سيدي العنتري', 'Sidi Lantri'),
(38, 'سيدي بوتوشنت', 'Sidi Boutouchent'),
(38, 'سيدي سليمان', 'Sidi Slimane'),
(38, 'سيدي عابد', 'Sidi Abed'),
(38, 'عماري', 'Ammari'),
(38, 'لرجام', 'Lardjem'),
(39, 'البياضة', 'Bayadha'),
(39, 'الحمراية', 'Hamraia'),
(39, 'الدبيلة', 'Debila'),
(39, 'الرباح', 'Robbah'),
(39, 'الرقيبة', 'Reguiba'),
(39, 'الطالب العربي', 'Taleb Larbi'),
(39, 'الطريفاوي', 'Trifaoui'),
(39, 'العقلة', 'El Ogla'),
(39, 'المقرن', 'Magrane'),
(39, 'النخلة', 'Nakhla'),
(39, 'الوادي', 'El-Oued'),
(39, 'اميه وانسة', 'Mih Ouansa'),
(39, 'بن قشة', 'Ben Guecha'),
(39, 'تغزوت', 'Taghzout'),
(39, 'حاسي خليفة', 'Hassi Khalifa'),
(39, 'حساني عبد الكريم', 'Hassani Abdelkrim'),
(39, 'دوار الماء', 'Douar El Maa'),
(39, 'سيدي عون', 'Sidi Aoun'),
(39, 'قمار', 'Guemar'),
(39, 'كوينين', 'Kouinine'),
(39, 'وادي العلندة', 'Oued El Alenda'),
(39, 'ورماس', 'Ourmes'),
(40, 'الحامة', 'El Hamma'),
(40, 'الرميلة', 'Remila'),
(40, 'المحمل', 'El Mahmal'),
(40, 'الولجة', 'El Oueldja'),
(40, 'انسيغة', 'Ensigha'),
(40, 'أولاد رشاش', 'Ouled Rechache'),
(40, 'بابار', 'Babar'),
(40, 'بغاي', 'Baghai'),
(40, 'بوحمامة', 'Bouhmama'),
(40, 'تاوزيانت', 'Taouzianat'),
(40, 'جلال', 'Djellal'),
(40, 'خنشلة', 'Khenchela'),
(40, 'خيران', 'Khirane'),
(40, 'ششار', 'Chechar'),
(40, 'شلية', 'Chelia'),
(40, 'طامزة', 'Tamza'),
(40, 'عين الطويلة', 'Ain Touila'),
(40, 'قايس', 'Kais'),
(40, 'متوسة', 'M''toussa'),
(40, 'مصارة', 'M''sara'),
(40, 'يابوس', 'Yabous'),
(41, 'الحدادة', 'Haddada'),
(41, 'الحنانشة', 'Hanencha'),
(41, 'الخضارة', 'Khedara'),
(41, 'الدريعة', 'Drea'),
(41, 'الراقوبة', 'Ragouba'),
(41, 'الزعرورية', 'Zaarouria'),
(41, 'الزوابي', 'Zouabi'),
(41, 'المراهنة', 'Merahna'),
(41, 'المشروحة', 'Machroha'),
(41, 'أم العظايم', 'Oum El Adhaim'),
(41, 'أولاد إدريس', 'Ouled Driss'),
(41, 'أولاد مومن', 'Ouled Moumen'),
(41, 'بئر بوحوش', 'Bir Bouhouche'),
(41, 'تاورة', 'Taoura'),
(41, 'ترقالت', 'Terraguelt'),
(41, 'تيفاش', 'Tiffech'),
(41, 'خميسة', 'Khemissa'),
(41, 'سافل الويدان', 'Safel El Ouiden'),
(41, 'سدراتة', 'Sedrata'),
(41, 'سوق أهراس', 'Souk Ahras'),
(41, 'سيدي فرج', 'Sidi Fredj'),
(41, 'عين الزانة', 'Ain Zana'),
(41, 'عين سلطان', 'Ain Soltane'),
(41, 'مداوروش', 'M''daourouche'),
(41, 'وادي الكبريت', 'Oued Kebrit'),
(41, 'ويلان', 'Ouillen'),
(42, 'أحمر العين', 'Ahmer El Ain'),
(42, 'أغبال', 'Aghbal'),
(42, 'الأرهاط', 'Larhat'),
(42, 'الحطاطبة', 'Attatba'),
(42, 'الداموس', 'Damous'),
(42, 'الشعيبة', 'Chaiba'),
(42, 'القليعة', 'Kolea'),
(42, 'الناظور', 'Nador'),
(42, 'بني ميلك', 'Beni Mileuk'),
(42, 'بواسماعيل', 'Bou Ismail'),
(42, 'بورقيقة', 'Bourkika'),
(42, 'بوهارون', 'Bou Haroun'),
(42, 'تيبازة', 'Tipaza'),
(42, 'حجرة النص', 'Hadjret Ennous'),
(42, 'حجوط', 'Hadjout'),
(42, 'خميستي', 'Khemisti'),
(42, 'دواودة', 'Douaouda'),
(42, 'سيدي راشد', 'Sidi Rached'),
(42, 'سيدي سميان', 'Sidi Semiane'),
(42, 'سيدي عامر', 'Sidi-Amar'),
(42, 'سيدي غيلاس', 'Sidi Ghiles'),
(42, 'شرشال', 'Cherchell'),
(42, 'عين تاقورايت', 'Ain Tagourait'),
(42, 'فوكة', 'Fouka'),
(42, 'قوراية', 'Gouraya'),
(42, 'مراد', 'Merad'),
(42, 'مسلمون', 'Messelmoun'),
(42, 'مناصر', 'Menaceur'),
(43, 'أحمد راشدي', 'Ahmed Rachedi'),
(43, 'اعميرة اراس', 'Amira Arres'),
(43, 'التلاغمة', 'Teleghma'),
(43, 'الرواشد', 'Rouached'),
(43, 'الشيقارة', 'Chigara'),
(43, 'العياضي برباس', 'El Ayadi Barbes'),
(43, 'القرارم قوقة', 'Grarem Gouga'),
(43, 'أولاد اخلوف', 'Ouled Khalouf'),
(43, 'بن يحي عبد الرحمن', 'Benyahia Abderrahmane'),
(43, 'بوحاتم', 'Bouhatem'),
(43, 'تاجنانت', 'Tadjenanet'),
(43, 'ترعي باينان', 'Terrai Bainen'),
(43, 'تسالة لمطاعي', 'Tassala Lematai'),
(43, 'تسدان حدادة', 'Tassadane Haddada'),
(43, 'تيبرقنت', 'Tiberguent'),
(43, 'حمالة', 'Hamala'),
(43, 'دراحي بوصلاح', 'Derrahi Bousselah'),
(43, 'زغاية', 'Zeghaia'),
(43, 'سيدي خليفة', 'Sidi Khelifa'),
(43, 'سيدي مروان', 'Sidi Merouane'),
(43, 'شلغوم العيد', 'Chelghoum Laid'),
(43, 'عين البيضاء أحريش', 'Ain Beida Harriche'),
(43, 'عين التين', 'Ain Tine'),
(43, 'عين الملوك', 'Ain Mellouk'),
(43, 'فرجيوة', 'Ferdjioua'),
(43, 'مشيرة', 'El Mechira'),
(43, 'ميلة', 'Mila'),
(43, 'مينار زارزة', 'Minar Zarza'),
(43, 'وادي العثمانية', 'Oued Athmenia'),
(43, 'وادي النجاء', 'Oued Endja'),
(43, 'وادي سقان', 'Oued Seguen'),
(43, 'يحي بني قشة', 'Yahia Beniguecha'),
(44, 'الحسانية', 'Hassania'),
(44, 'الحسينية', 'Hoceinia'),
(44, 'الروينة', 'Rouina'),
(44, 'العامرة', 'El-Amra'),
(44, 'العبادية', 'El-Abadia'),
(44, 'العطاف', 'El-Attaf'),
(44, 'الماين', 'El-Maine'),
(44, 'المخاطرية', 'Mekhatria'),
(44, 'بئر ولد خليفة', 'Bir-Ould-Khelifa'),
(44, 'بربوش', 'Birbouche'),
(44, 'برج الأمير خالد', 'Bordj-Emir-Khaled'),
(44, 'بطحية', 'Bathia'),
(44, 'بلعاص', 'Belaas'),
(44, 'بن علال', 'Ben Allal'),
(44, 'بوراشد', 'Bourached'),
(44, 'بومدفع', 'Boumedfaa'),
(44, 'تاشتة زقاغة', 'Tacheta Zegagha'),
(44, 'تبركانين', 'Tiberkanine'),
(44, 'جليدة', 'Djelida'),
(44, 'جمعة أولاد الشيخ', 'Djemaa Ouled Cheikh'),
(44, 'جندل', 'Djendel'),
(44, 'حمام ريغة', 'Hammam-Righa'),
(44, 'خميس مليانة', 'Khemis-Miliana'),
(44, 'زدين', 'Zeddine'),
(44, 'سيدي الأخضر', 'Sidi-Lakhdar'),
(44, 'طارق بن زياد', 'Tarik-Ibn-Ziad'),
(44, 'عريب', 'Arib'),
(44, 'عين الاشياخ', 'Ain-Lechiakh'),
(44, 'عين البنيان', 'Ain-Benian'),
(44, 'عين التركي', 'Ain-Torki'),
(44, 'عين الدفلى', 'Ain-Defla'),
(44, 'عين السلطان', 'Ain-Soltane'),
(44, 'عين بويحيى', 'Ain-Bouyahia'),
(44, 'مليانة', 'Miliana'),
(44, 'واد الجمعة', 'Oued Djemaa'),
(44, 'وادي الشرفاء', 'Oued Chorfa'),
(45, 'البيوض', 'El Biodh'),
(45, 'القصدير', 'Kasdir'),
(45, 'المشرية', 'Mecheria'),
(45, 'النعامة', 'Naama'),
(45, 'تيوت', 'Tiout'),
(45, 'جنين بورزق', 'Djenienne Bourezg'),
(45, 'سفيسيفة', 'Sfissifa'),
(45, 'عسلة', 'Asla'),
(45, 'عين الصفراء', 'Ain Sefra'),
(45, 'عين بن خليل', 'Ain Ben Khelil'),
(45, 'مغرار', 'Moghrar'),
(45, 'مكمن بن عمار', 'Makmen Ben Amar'),
(46, 'أغلال', 'Aghlal'),
(46, 'الأمير عبد القادر', 'Emir Abdelkader'),
(46, 'الحساسنة', 'Hassasna'),
(46, 'العامرية', 'El Amria'),
(46, 'المالح', 'El Maleh'),
(46, 'المساعيد', 'El Messaid'),
(46, 'أولاد الكيحل', 'Ouled Kihal'),
(46, 'أولاد بوجمعة', 'Ouled Boudjemaa'),
(46, 'بني صاف', 'Beni Saf'),
(46, 'بوزجار', 'Bouzedjar'),
(46, 'تارقة', 'Terga'),
(46, 'تامزورة', 'Tamzoura'),
(46, 'حاسي الغلة', 'Hassi El Ghella'),
(46, 'حمام بوحجر', 'Hammam Bou Hadjar'),
(46, 'سيدي بن عدة', 'Sidi Ben Adda'),
(46, 'سيدي بومدين', 'Sidi Boumediene'),
(46, 'سيدي صافي', 'Sidi Safi'),
(46, 'سيدي ورياش', 'Sidi Ouriache'),
(46, 'شعبة اللحم', 'Chaabat El Ham'),
(46, 'شنتوف', 'Chentouf'),
(46, 'عقب الليل', 'Aoubellil'),
(46, 'عين الأربعاء', 'Ain El Arbaa'),
(46, 'عين الطلبة', 'Ain Tolba'),
(46, 'عين الكيحل', 'Ain Kihal'),
(46, 'عين تموشنت', 'Ain Temouchent'),
(46, 'وادي الصباح', 'Oued Sebbah'),
(46, 'وادي برقش', 'Oued Berkeche'),
(46, 'ولهاصة الغرابة', 'Oulhaca El Gheraba'),
(47, 'العطف', 'El Atteuf'),
(47, 'القرارة', 'El Guerrara'),
(47, 'المنصورة', 'Mansoura'),
(47, 'بريان', 'Berriane'),
(47, 'بونورة', 'Bounoura'),
(47, 'زلفانة', 'Zelfana'),
(47, 'سبسب', 'Sebseb'),
(47, 'ضاية بن ضحوة', 'Dhayet Bendhahoua'),
(47, 'غرداية', 'Ghardaia'),
(47, 'متليلي', 'Metlili'),
(48, 'الحاسي', 'El Hassi'),
(48, 'الحمادنة', 'El H''madna'),
(48, 'الرمكة', 'Ramka'),
(48, 'القطار', 'El-Guettar'),
(48, 'القلعة', 'Kalaa'),
(48, 'المطمر', 'El-Matmar'),
(48, 'الولجة', 'El Ouldja'),
(48, 'أولاد سيدي الميهوب', 'Ouled Sidi Mihoub'),
(48, 'أولاد يعيش', 'Ouled Aiche'),
(48, 'بلعسل بوزقزة', 'Belaassel Bouzagza'),
(48, 'بن داود', 'Bendaoud'),
(48, 'بني درقن', 'Beni Dergoun'),
(48, 'بني زنطيس', 'Beni Zentis'),
(48, 'جديوية', 'Djidiouia'),
(48, 'حد الشكالة', 'Had Echkalla'),
(48, 'حمري', 'Hamri'),
(48, 'دار بن عبد الله', 'Dar Ben Abdelah'),
(48, 'زمورة', 'Zemmoura'),
(48, 'سوق الحد', 'Souk El Had'),
(48, 'سيدي أمحمد بن علي', 'Sidi M''hamed Benali'),
(48, 'سيدي امحمد بن عودة', 'Sidi M''hamed Benaouda'),
(48, 'سيدي خطاب', 'Sidi Khettab'),
(48, 'سيدي سعادة', 'Sidi Saada'),
(48, 'سيدي لزرق', 'Sidi Lazreg'),
(48, 'عمي موسى', 'Ammi Moussa'),
(48, 'عين الرحمة', 'Ain Rahma'),
(48, 'عين طارق', 'Ain-Tarek'),
(48, 'غليزان', 'Relizane'),
(48, 'لحلاف', 'Lahlef'),
(48, 'مازونة', 'Mazouna'),
(48, 'مديونة', 'Mediouna'),
(48, 'مرجة سيدي عابد', 'Merdja Sidi Abed'),
(48, 'منداس', 'Mendes'),
(48, 'وادي الجمعة', 'Oued El Djemaa'),
(48, 'وادي السلام', 'Oued Essalem'),
(48, 'وادي رهيو', 'Oued-Rhiou'),
(48, 'واريزان', 'Ouarizane'),
(48, 'يلل', 'Yellel'),
(49, 'المطارفة', 'Metarfa'),
(49, 'أوقروت', 'Aougrout'),
(49, 'أولاد السعيد', 'Ouled Said'),
(49, 'أولاد عيسى', 'Ouled Aissa'),
(49, 'تنركوك', 'Tinerkouk'),
(49, 'تيميمون', 'Timimoun'),
(49, 'دلدول', 'Deldoul'),
(49, 'شروين', 'Charouine'),
(49, 'طالمين', 'Talmine'),
(49, 'قصر قدور', 'Ksar Kaddour'),
(50, 'برج باجي مختار', 'Bordj Badji Mokhtar'),
(50, 'تيمياوين', 'Timiaouine'),
(51, 'الدوسن', 'Doucen'),
(51, 'الشعيبة', 'Chaiba'),
(51, 'أولاد جلال', 'Ouled Djellal'),
(51, 'بسباس', 'Besbes'),
(51, 'رأس الميعاد', 'Ras El Miad'),
(51, 'سيدي خالد', 'Sidi Khaled'),
(52, 'إقلي', 'Igli'),
(52, 'القصابي', 'Ksabi'),
(52, 'الواتة', 'El Ouata'),
(52, 'أولاد خضير', 'Ouled-Khodeir'),
(52, 'بن يخلف', 'Beni-Ikhlef'),
(52, 'بني عباس', 'Beni-Abbes'),
(52, 'تامترت', 'Tamtert'),
(52, 'تبلبالة', 'Tabelbala'),
(52, 'تيمودي', 'Timoudi'),
(52, 'كرزاز', 'Kerzaz'),
(53, 'إن صالح', 'Ain Salah'),
(53, 'إينغر', 'Inghar'),
(53, 'فقارة الزوى', 'Foggaret Ezzoua'),
(54, 'تين زواتين', 'Tin Zouatine'),
(54, 'عين قزام', 'Ain Guezzam'),
(55, 'الحجيرة', 'El-Hadjira'),
(55, 'الزاوية العابدية', 'Zaouia El Abidia'),
(55, 'الطيبات', 'Taibet'),
(55, 'العالية', 'El Alia'),
(55, 'المقارين', 'Megarine'),
(55, 'المنقر', 'M''naguer'),
(55, 'النزلة', 'Nezla'),
(55, 'بلدة اعمر', 'Blidet Amor'),
(55, 'بن ناصر', 'Benaceur'),
(55, 'تبسبست', 'Tebesbest'),
(55, 'تقرت', 'Touggourt'),
(55, 'تماسين', 'Temacine'),
(55, 'سيدي سليمان', 'Sidi Slimane'),
(56, 'برج الحواس', 'Bordj El Haouass'),
(56, 'جانت', 'Djanet'),
(57, 'المرارة', 'M''rara'),
(57, 'المغير', 'El-M''ghaier'),
(57, 'أم الطيور', 'Oum Touyour'),
(57, 'تندلة', 'Tenedla'),
(57, 'جامعة', 'Djamaa'),
(57, 'سطيل', 'Still'),
(57, 'سيدي خليل', 'Sidi Khelil'),
(57, 'سيدي عمران', 'Sidi Amrane'),
(58, 'المنيعة', 'El Meniaa'),
(58, 'حاسي الفحل', 'Hassi Fehal'),
(58, 'حاسي القارة', 'Hassi Gara'),
(59, 'آفلو', 'Aflou'),
(59, 'البيضاء', 'El Beïdha'),
(59, 'الحاج المشري', 'Hadj Mechri'),
(59, 'الغيشة', 'El Ghicha'),
(59, 'بريدة', 'Brida'),
(59, 'تاويالة', 'Taouiala'),
(59, 'سبقاق', 'Sebgag'),
(59, 'سيدي بوزيد', 'Sidi Bouzid'),
(59, 'عين سيدي علي', 'Aïn Sidi Ali'),
(59, 'قلتة سيدي سعد', 'Gueltat Sidi Saad'),
(59, 'وادي مرة', 'Oued Morra'),
(59, 'وادي مزي', 'Oued M''Zi'),
(60, 'الجزار', 'Djezzar'),
(60, 'امدوكال', 'M''Doukal'),
(60, 'أولاد عمار', 'Ouled Ammar'),
(60, 'بريكة', 'Barika'),
(60, 'بيطام', 'Bitam'),
(60, 'تيلاطو', 'Tilatou'),
(60, 'سقانة', 'Seggana'),
(60, 'عبد القادر عزيل', 'Abdelkader Azil'),
(61, 'البرانيس', 'Branis'),
(61, 'القنطرة', 'El Kantara'),
(61, 'الوطاية', 'El Outaya'),
(61, 'جمورة', 'Djemourah'),
(61, 'عين زعطوط', 'Aïn Zaatout'),
(62, 'العقلة المالحة', 'El Ogla El Melha'),
(62, 'بئر العاتر', 'Bir El Ater'),
(62, 'فركان', 'Ferkane'),
(62, 'نقرين', 'Negrine'),
(63, 'البويهي', 'El Bouihi'),
(63, 'العريشة', 'El Aricha'),
(63, 'القور', 'El Gor'),
(63, 'سيدي الجيلالي', 'Sidi Djillali'),
(64, 'الرشايقة', 'Rechaiga'),
(64, 'بوقرة', 'Bougara'),
(64, 'حمادية', 'Hamadia'),
(64, 'زمالة الأمير عبد القادر', 'Zmalet El Emir Abdelkader'),
(64, 'سرقين', 'Serguine'),
(64, 'قصر الشلالة', 'Ksar Chellala'),
(65, 'البيرين', 'Birine'),
(65, 'الخميس', 'El Khemis'),
(65, 'بنهار', 'Benhar'),
(65, 'بويرة الأحدب', 'Bouira Lahdab'),
(65, 'حاسي فدول', 'Hassi Fedoul'),
(65, 'حد الصحاري', 'Had Sahary'),
(65, 'سيدي لعجال', 'Sidi Ladjel'),
(65, 'عين فقة', 'Aïn Fekka'),
(65, 'عين وسارة', 'Aïn Ouessara'),
(65, 'قرنيني', 'Guernini'),
(66, 'أم العظام', 'Oum Laadham'),
(66, 'دلدول', 'Deldoul'),
(66, 'سد رحال', 'Sed Rahal'),
(66, 'سلمانة', 'Selmana'),
(66, 'عمورة', 'Amourah'),
(66, 'فيض البطمة', 'Faïdh El Botma'),
(66, 'قطارة', 'Guettara'),
(66, 'مسعد', 'Messaad'),
(67, 'البواعيش', 'Bouaiche'),
(67, 'السانق', 'Saneg'),
(67, 'الشهبونية', 'Chahbounia'),
(67, 'العوينات', 'El Ouinet'),
(67, 'الكاف الأخضر', 'Kef Lakhdar'),
(67, 'المفاتحة', 'M''Fatha'),
(67, 'أم الجليل', 'Oum El Djallil'),
(67, 'أولاد عنتر', 'Ouled Antar'),
(67, 'أولاد معرف', 'Ouled Maaref'),
(67, 'أولاد هلال', 'Ouled Hellal'),
(67, 'بوغار', 'Boghar'),
(67, 'بوغزول', 'Boughezoul'),
(67, 'تافراوت', 'Tafraout'),
(67, 'دراق', 'Derrag'),
(67, 'سيدي دمد', 'Sidi Damed'),
(67, 'شلالة العذاورة', 'Chelalet El Adhaoura'),
(67, 'شنيقل', 'Cheniguel'),
(67, 'عزيز', 'Aziz'),
(67, 'عين القصير', 'Aïn Ouksir'),
(67, 'عين بوسيف', 'Aïn Boucif'),
(67, 'قصر البخاري', 'Ksar El Boukhari'),
(68, 'الحوامد', 'El Houamed'),
(68, 'الخبانة', 'Khoubana'),
(68, 'الزرزور', 'Zarzour'),
(68, 'الهامل', 'El Hamel'),
(68, 'امجدل', 'Medjedel'),
(68, 'امسيف', 'M''Cif'),
(68, 'أولاد سليمان', 'Ouled Slimane'),
(68, 'أولاد سيدي إبراهيم', 'Ouled Sidi Brahim'),
(68, 'بئر الفضة', 'Bir Foda'),
(68, 'بن سرور', 'Ben Srour'),
(68, 'بنزوه', 'Benzouh'),
(68, 'بوسعادة', 'Bou Saada'),
(68, 'تامسة', 'Tamsa'),
(68, 'جبل مساعد', 'Djebel Messaad'),
(68, 'سليم', 'Slim'),
(68, 'سيدي امحمد', 'Sidi M''Hamed'),
(68, 'سيدي عامر', 'Sidi Ameur'),
(68, 'عين الريش', 'Aïn Errich'),
(68, 'عين الملح', 'Aïn El Meleh'),
(68, 'عين فارس', 'Aïn Farès'),
(68, 'محمد بوضياف', 'Mouhamed Boudiaf'),
(68, 'مناعة', 'Menaâ'),
(68, 'ولتام', 'Oultem'),
(69, 'أربوات', 'Arbaouat'),
(69, 'الأبيض سيدي الشيخ', 'El Abiodh Sidi Cheikh'),
(69, 'البنود', 'El Bnoud'),
(69, 'الشلالة', 'Chellala'),
(69, 'المحرة', 'El Meharra'),
(69, 'بوسمغون', 'Boussemghoun'),
(69, 'عين العراك', 'Aïn El Orak')
on conflict (wilaya_code, name_ar) do nothing;

-- ######## 20250101000400_seed_delivery.sql ########
-- GENERATED by scripts/generate-location-data.mjs — do not edit by hand.
-- Prices transcribed from the owner's delivery price list. Wilayas missing from that list
-- (38-42, 51, 59-69) have NULL prices and are disabled until set in /admin/delivery.

insert into public.delivery_prices (wilaya_code, wilaya_name, home_price, office_price, is_active) values
(1, 'أدرار', 1100, 850, true),
(2, 'الشلف', 700, 400, true),
(3, 'الأغواط', 800, 450, true),
(4, 'أم البواقي', 700, 450, true),
(5, 'باتنة', 700, 400, true),
(6, 'بجاية', 700, 400, true),
(7, 'بسكرة', 700, 450, true),
(8, 'بشار', 1000, 750, true),
(9, 'البليدة', 500, 300, true),
(10, 'البويرة', 700, 400, true),
(11, 'تمنراست', 1100, 900, true),
(12, 'تبسة', 800, 450, true),
(13, 'تلمسان', 700, 450, true),
(14, 'تيارت', 700, 400, true),
(15, 'تيزي وزو', 700, 400, true),
(16, 'الجزائر', 400, 250, true),
(17, 'الجلفة', 750, 450, true),
(18, 'جيجل', 700, 400, true),
(19, 'سطيف', 700, 350, true),
(20, 'سعيدة', 700, 550, true),
(21, 'سكيكدة', 700, 350, true),
(22, 'سيدي بلعباس', 700, 400, true),
(23, 'عنابة', 700, 450, true),
(24, 'قالمة', 700, 350, true),
(25, 'قسنطينة', 700, 400, true),
(26, 'المدية', 600, 300, true),
(27, 'مستغانم', 700, 400, true),
(28, 'المسيلة', 700, 350, true),
(29, 'معسكر', 700, 450, true),
(30, 'ورقلة', 800, 500, true),
(31, 'وهران', 700, 400, true),
(32, 'البيض', 900, 500, true),
(33, 'إليزي', 1200, 1100, true),
(34, 'برج بوعريريج', 700, 350, true),
(35, 'بومرداس', 600, 300, true),
(36, 'الطارف', 700, 450, true),
(37, 'تندوف', 1300, 850, true),
(38, 'تيسمسيلت', null, null, false),
(39, 'الوادي', null, null, false),
(40, 'خنشلة', null, null, false),
(41, 'سوق أهراس', null, null, false),
(42, 'تيبازة', null, null, false),
(43, 'ميلة', 700, 400, true),
(44, 'عين الدفلى', 700, 400, true),
(45, 'النعامة', 900, 650, true),
(46, 'عين تموشنت', 700, 450, true),
(47, 'غرداية', 800, 450, true),
(48, 'غليزان', 700, 400, true),
(49, 'تيميمون', 1000, 750, true),
(50, 'برج باجي مختار', 1800, null, true),
(51, 'أولاد جلال', null, null, false),
(52, 'بني عباس', 1200, 700, true),
(53, 'إن صالح', 1000, 1000, true),
(54, 'عين قزام', null, null, false),
(55, 'تقرت', 800, 550, true),
(56, 'جانت', null, null, false),
(57, 'المغير', 800, null, true),
(58, 'المنيعة', 1000, 700, true),
(59, 'آفلو', null, null, false),
(60, 'بريكة', null, null, false),
(61, 'القنطرة', null, null, false),
(62, 'بئر العاتر', null, null, false),
(63, 'العريشة', null, null, false),
(64, 'قصر الشلالة', null, null, false),
(65, 'عين وسارة', null, null, false),
(66, 'مسعد', null, null, false),
(67, 'قصر البخاري', null, null, false),
(68, 'بوسعادة', null, null, false),
(69, 'الأبيض سيدي الشيخ', null, null, false)
on conflict (wilaya_code) do nothing;

-- ######## 20250101000500_seed_catalog.sql ########
-- =====================================================================
-- Initial catalog: product, 3 offers, store settings
-- (Everything here is editable later from /admin.)
-- =====================================================================

insert into public.products (id, slug, name, description, images, colors, sizes) values (
  '00000000-0000-4000-8000-000000000001',
  'slim-n-lift',
  'قميص التنحيف للرجال Slim''N Lift',
  'قميص تنحيف للرجال بتصميم مشدود يمنحك مظهراً أنحف وقواماً أكثر شداً عند ارتدائه. متوفر باللونين الأبيض والأسود.',
  array['/product/shirt-main.jpg', '/product/box-crop.jpg'],
  array['white', 'black'],
  array['S', 'M', 'L', 'XL', 'XXL']
) on conflict (id) do nothing;

insert into public.offers (product_id, name, quantity, price, reference_price, savings, savings_label, badge_text, is_featured, sort_order) values
  ('00000000-0000-4000-8000-000000000001', 'قميص واحد',   1, 1800, null, null, null,            null,                 false, 1),
  ('00000000-0000-4000-8000-000000000001', 'قميصان',      2, 2400, null, null, null,            null,                 false, 2),
  ('00000000-0000-4000-8000-000000000001', '3 قمصان',     3, 3200, 3900, 700,  'وفّر 700 دج',  'العرض الأكثر طلباً', true,  3);

insert into public.store_settings (key, value, is_public) values
  ('store_name',           'Slim For Him', true),
  ('whatsapp_number',      '',             true),   -- international format, digits only, e.g. 213550123456
  ('contact_phone',        '',             true),
  ('contact_email',        '',             true),
  ('contact_address',      '',             true),
  ('meta_pixel_id',        '',             true),
  ('meta_purchase_event',  'delivered',    false),  -- order status that fires the Purchase event
  ('sheets_enabled',       'true',         false),
  ('sheets_spreadsheet_id','',             false)
on conflict (key) do nothing;

-- ######## 20250101000600_storage.sql ########
-- =====================================================================
-- Storage bucket for product images (public read, admin write)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-images', 'product-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "product images: admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and (select public.is_admin()));
create policy "product images: admin update" on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));
create policy "product images: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and (select public.is_admin()));

-- ######## 20250101000700_shipping_notifications.sql ########
-- =====================================================================
-- Shipping (Ecotrack) + Telegram notification bookkeeping + new settings.
-- Safe to run more than once.
-- =====================================================================
alter table public.orders
  add column if not exists shipping_provider     text,
  add column if not exists tracking_number       text,
  add column if not exists shipping_state        text check (shipping_state in ('created', 'validated')),
  add column if not exists shipping_status       text,          -- latest raw courier status
  add column if not exists shipping_pushed_at    timestamptz,
  add column if not exists shipping_validated_at timestamptz,
  add column if not exists shipping_checked_at   timestamptz,
  add column if not exists shipping_error        text,
  add column if not exists telegram_notified_at  timestamptz;

create unique index if not exists orders_tracking_uq on public.orders (tracking_number) where tracking_number is not null;
create index if not exists orders_shipping_idx on public.orders (shipping_state);

insert into public.store_settings (key, value, is_public) values
  ('ecotrack_enabled',        'false', false),
  ('ecotrack_base_url',       '',      false),   -- e.g. https://your-company.ecotrack.dz
  ('ecotrack_boutique',       '',      false),   -- optional shop name sent to the courier
  ('ecotrack_auto_delivered', 'true',  false),   -- courier says delivered => order becomes "delivered"
  ('telegram_enabled',        'false', false),
  ('telegram_chat_id',        '',      false),
  ('meta_capi_enabled',       'true',  false),
  ('meta_test_event_code',    '',      false)
on conflict (key) do nothing;

-- ######## 20250101000800_visits.sql ########
-- =====================================================================
-- First-party visit analytics (no raw IP, no cookies with personal data).
-- Rows are written only by the server (service_role); only admins can read.
-- =====================================================================
create table if not exists public.visits (
  id          bigint generated always as identity primary key,
  visited_at  timestamptz not null default now(),
  visitor_id  text not null check (char_length(visitor_id) between 8 and 64),
  path        text not null default '/',
  country     text,
  region_code text,
  wilaya_code smallint references public.wilayas (code) on delete set null,
  city        text,
  device      text check (device in ('mobile','desktop','tablet')),
  source      text
);
create index if not exists visits_time_idx on public.visits (visited_at desc);
create index if not exists visits_wilaya_idx on public.visits (wilaya_code);

alter table public.visits enable row level security;
revoke all on public.visits from anon, authenticated;
grant select on public.visits to authenticated;
grant all on public.visits to service_role;
grant usage, select on sequence public.visits_id_seq to service_role;

drop policy if exists "visits: admin read" on public.visits;
create policy "visits: admin read" on public.visits for select to authenticated using (public.is_admin());

create or replace function public.visit_stats(p_days integer default 30)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  d integer := least(greatest(coalesce(p_days, 30), 1), 365);
  since timestamptz := date_trunc('day', now()) - ((d - 1) || ' days')::interval;
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'days', d,
    'views', (select count(*) from visits where visited_at >= since),
    'visitors', (select count(distinct visitor_id) from visits where visited_at >= since),
    'orders', (select count(*) from orders where created_at >= since and order_status <> 'cancelled'),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('dy', to_char(g, 'MM-DD'), 'visitors', coalesce(x.v, 0)) order by g)
      from generate_series(since::date, current_date, interval '1 day') g
      left join (select visited_at::date dt, count(distinct visitor_id) v from visits where visited_at >= since group by 1) x on x.dt = g::date
    ), '[]'::jsonb),
    'by_wilaya', coalesce((
      select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'visitors', vis, 'orders', ord) order by vis desc)
      from (
        select coalesce(w.code, 0) code, coalesce(w.name_ar, 'غير معروف') as name, count(distinct v2.visitor_id) vis,
               (select count(*) from orders o where o.wilaya_code = w.code and o.created_at >= since and o.order_status <> 'cancelled') ord
        from visits v2 left join wilayas w on w.code = v2.wilaya_code
        where v2.visited_at >= since and (v2.country = 'DZ' or v2.country is null)
        group by w.code, w.name_ar order by vis desc limit 70
      ) t
    ), '[]'::jsonb),
    'by_country', coalesce((select jsonb_agg(jsonb_build_object('country', c, 'visitors', n) order by n desc)
      from (select coalesce(country, '??') c, count(distinct visitor_id) n from visits where visited_at >= since group by 1 order by n desc limit 8) t), '[]'::jsonb),
    'by_source', coalesce((select jsonb_agg(jsonb_build_object('source', s, 'visitors', n) order by n desc)
      from (select coalesce(source, 'مباشر') s, count(distinct visitor_id) n from visits where visited_at >= since group by 1 order by n desc limit 10) t), '[]'::jsonb),
    'by_device', coalesce((select jsonb_agg(jsonb_build_object('device', s, 'visitors', n) order by n desc)
      from (select coalesce(device, 'unknown') s, count(distinct visitor_id) n from visits where visited_at >= since group by 1) t), '[]'::jsonb)
  ) into v;
  return v;
end;
$$;
revoke all on function public.visit_stats(integer) from public, anon;
grant execute on function public.visit_stats(integer) to authenticated, service_role;

