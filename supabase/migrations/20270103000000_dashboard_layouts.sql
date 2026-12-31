-- Each person's own overview page: which widgets, in which order. One row per
-- person and farm; without one the app shows its starting layout.
-- Run once in the Supabase SQL editor (after 20270102000000_sale_session.sql).
create table if not exists public.dashboard_layouts (
  farm_id     uuid not null references public.farms (id) on delete cascade,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  widgets     text[] not null check (cardinality(widgets) <= 60),
  updated_at  timestamptz not null default now(),
  primary key (farm_id, user_id)
);
create index if not exists dashboard_layouts_user_idx on public.dashboard_layouts (user_id);

alter table public.dashboard_layouts enable row level security;
drop policy if exists "dashboard_layouts: own" on public.dashboard_layouts;
create policy "dashboard_layouts: own" on public.dashboard_layouts
  for all to authenticated
  using (user_id = (select auth.uid()) and public.is_farm_member(farm_id))
  with check (user_id = (select auth.uid()) and public.is_farm_member(farm_id));
revoke all on public.dashboard_layouts from anon;
grant select, insert, update, delete on public.dashboard_layouts to authenticated;

notify pgrst, 'reload schema';
