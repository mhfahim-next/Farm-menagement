-- Super admin → Supabase usage: how big the database and the files are, which
-- tables and folders take the room, and how that grows. Run once in the
-- Supabase SQL editor (after 20270105000000_milk_whole_herd.sql). The website
-- works without it; only that one page needs it.

-- Which Supabase plan the project is on (its limits), the day the billing cycle
-- starts and the organization's slug. Nothing secret: the token is a server setting.
create table public.supabase_usage_settings (
  id         smallint primary key default 1 check (id = 1),
  plan       text not null default 'free' check (plan in ('free', 'pro')),
  cycle_day  smallint not null default 1 check (cycle_day between 1 and 31),
  org_slug   text check (org_slug ~ '^[A-Za-z0-9_-]{1,64}$'),
  updated_at timestamptz not null default now()
);
insert into public.supabase_usage_settings (id) values (1);

-- One line per day, to show the growth.
create table public.supabase_size_days (
  day        date primary key,
  db_bytes   bigint not null,
  file_bytes bigint not null
);

-- Only through the functions below.
alter table public.supabase_usage_settings enable row level security;
alter table public.supabase_size_days enable row level security;
revoke all on public.supabase_usage_settings, public.supabase_size_days from anon, authenticated;

-- Today's sizes; the morning job calls it, and so does opening the page.
create function public.record_supabase_size()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.supabase_size_days (day, db_bytes, file_bytes)
  values (
    (now() at time zone 'Asia/Dhaka')::date,
    pg_catalog.pg_database_size(pg_catalog.current_database()),
    (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o)
  )
  on conflict (day) do update set db_bytes = excluded.db_bytes, file_bytes = excluded.file_bytes;
$$;
revoke execute on function public.record_supabase_size() from public, anon, authenticated;
grant execute on function public.record_supabase_size() to service_role;

create function public.admin_supabase_usage()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  perform public.admin_assert();
  perform public.record_supabase_size();
  return jsonb_build_object(
    'settings', (select jsonb_build_object('plan', s.plan, 'cycle_day', s.cycle_day, 'org_slug', s.org_slug) from public.supabase_usage_settings s where s.id = 1),
    'now', (select jsonb_build_object('day', d.day, 'db', d.db_bytes, 'files', d.file_bytes) from public.supabase_size_days d where d.day = v_today),
    -- The oldest line of the last 30 days, to compare with.
    'before', (select jsonb_build_object('day', d.day, 'db', d.db_bytes, 'files', d.file_bytes)
                 from public.supabase_size_days d where d.day >= v_today - 30 and d.day < v_today order by d.day limit 1),
    'tables', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'bytes', x.bytes) order by x.bytes desc), '[]')
                 from (select case when n.nspname = 'public' then c.relname::text else n.nspname || '.' || c.relname end as name,
                              pg_catalog.pg_total_relation_size(c.oid) as bytes
                         from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                        where c.relkind in ('r', 'm') and n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\_t%'
                        order by 2 desc limit 8) x),
    'folders', (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'bytes', x.bytes, 'files', x.files) order by x.bytes desc, x.name), '[]')
                  from (select b.id as name, coalesce(sum((o.metadata ->> 'size')::bigint), 0) as bytes, count(o.id) as files
                          from storage.buckets b left join storage.objects o on o.bucket_id = b.id group by b.id) x)
  );
end;
$$;
revoke execute on function public.admin_supabase_usage() from public, anon;
grant execute on function public.admin_supabase_usage() to authenticated;

create function public.admin_set_supabase_usage(p_plan text, p_cycle_day integer, p_org_slug text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  update public.supabase_usage_settings
     set plan = p_plan, cycle_day = p_cycle_day, org_slug = nullif(btrim(p_org_slug), ''), updated_at = now()
   where id = 1;
  perform public.admin_log('settings.supabase_usage', 'system', '1', jsonb_build_object('plan', p_plan, 'cycle_day', p_cycle_day));
end;
$$;
revoke execute on function public.admin_set_supabase_usage(text, integer, text) from public, anon;
grant execute on function public.admin_set_supabase_usage(text, integer, text) to authenticated;
