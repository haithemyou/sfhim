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
