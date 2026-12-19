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
