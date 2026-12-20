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
