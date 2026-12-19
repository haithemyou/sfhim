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
