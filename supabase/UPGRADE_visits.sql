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
