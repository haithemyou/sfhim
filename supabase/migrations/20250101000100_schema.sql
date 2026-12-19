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
