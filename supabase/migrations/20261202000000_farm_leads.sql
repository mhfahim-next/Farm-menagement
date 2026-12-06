-- ---------------------------------------------------------------------
-- Sales leads: farms to invite to FarmFlows (first list: Google Maps
-- listings, Dec 2026). Only super admins can see or change them; farmers,
-- visitors and the mobile app have no access. Admin → Leads.
--
-- Status keys (labels are in the app): not_contacted, no_answer, interested,
-- follow_up, not_interested, customer, do_not_contact ("don't call again").
-- ---------------------------------------------------------------------

create table if not exists public.farm_leads (
  id                bigint generated always as identity primary key,
  name              text not null check (length(trim(name)) between 1 and 200),
  farm_type         text not null default 'Other farm' check (farm_type in (
                      'Dairy / Cattle', 'Poultry / Layer', 'Dairy + Poultry', 'Agro (mixed)',
                      'Goat / Sheep', 'Duck', 'Quail', 'Hatchery', 'Buffalo', 'Fish + Agro', 'Other farm')),
  district          text,
  division          text check (division in ('Dhaka', 'Mymensingh', 'Chattogram', 'Sylhet', 'Rajshahi', 'Rangpur', 'Khulna', 'Barishal')),
  phone             text,
  operator          text,
  whatsapp_url      text check (whatsapp_url is null or whatsapp_url ~ '^https://'),
  email             text,
  website           text check (website is null or website ~ '^https?://'),
  address           text,
  google_category   text,
  country           text not null default 'Bangladesh',
  lat               double precision,
  lng               double precision,
  maps_url          text check (maps_url is null or maps_url ~ '^https://'),
  status            text not null default 'not_contacted' check (status in (
                      'not_contacted', 'no_answer', 'interested', 'follow_up', 'not_interested', 'customer', 'do_not_contact')),
  notes             text check (notes is null or length(notes) <= 2000),
  source            text,
  last_contacted_at timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.farm_leads is 'Super-admin-only sales leads (farms to invite to FarmFlows). Never shown publicly.';

create index if not exists farm_leads_division_idx on public.farm_leads (division, district);
create index if not exists farm_leads_type_idx on public.farm_leads (farm_type);
create index if not exists farm_leads_status_idx on public.farm_leads (status);
-- The same farm is not imported twice.
create unique index if not exists farm_leads_same_farm_uq
  on public.farm_leads (lower(name), coalesce(phone, ''), coalesce(district, ''));

drop trigger if exists set_updated_at on public.farm_leads;
create trigger set_updated_at before update on public.farm_leads
  for each row execute function public.set_updated_at();

alter table public.farm_leads enable row level security;

-- Reads only; changes go through the functions below (checked and audit-logged).
drop policy if exists "farm_leads: super admin read" on public.farm_leads;
create policy "farm_leads: super admin read" on public.farm_leads
  for select to authenticated using (public.is_super_admin());

revoke all on public.farm_leads from anon;
revoke insert, update, delete on public.farm_leads from authenticated;
grant select on public.farm_leads to authenticated;

-- ---------------------------------------------------------------------
-- After a call: status, note, and (optionally) "contacted now".
-- ---------------------------------------------------------------------
create or replace function public.admin_update_lead(p_id bigint, p_status text, p_notes text, p_contacted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  update public.farm_leads
     set status = p_status,
         notes = nullif(trim(p_notes), ''),
         last_contacted_at = case when p_contacted then now() else last_contacted_at end
   where id = p_id;
  if not found then
    raise exception 'Lead not found.' using errcode = 'P0002';
  end if;
  perform public.admin_log('lead.update', 'farm_lead', p_id::text, jsonb_build_object('status', p_status));
end;
$$;
revoke execute on function public.admin_update_lead(bigint, text, text, boolean) from public, anon;
grant execute on function public.admin_update_lead(bigint, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Import a list (rows already cleaned by the app). Farms already in the
-- list (same name, phone and district) are skipped, never overwritten.
-- ---------------------------------------------------------------------
create or replace function public.admin_import_leads(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total int := coalesce(jsonb_array_length(p_rows), 0);
  v_added int;
begin
  perform public.admin_assert();
  if v_total > 5000 then
    raise exception 'At most 5000 rows at a time.' using errcode = '22023';
  end if;
  with added as (
    insert into public.farm_leads (name, farm_type, district, division, phone, operator, whatsapp_url, email, website,
                                   address, google_category, country, lat, lng, maps_url, status, notes, source)
    select r.name, coalesce(r.farm_type, 'Other farm'), r.district, r.division, r.phone, r.operator, r.whatsapp_url,
           r.email, r.website, r.address, r.google_category, coalesce(r.country, 'Bangladesh'), r.lat, r.lng, r.maps_url,
           coalesce(r.status, 'not_contacted'), r.notes, r.source
      from jsonb_to_recordset(p_rows) as r(
        name text, farm_type text, district text, division text, phone text, operator text, whatsapp_url text,
        email text, website text, address text, google_category text, country text, lat double precision,
        lng double precision, maps_url text, status text, notes text, source text)
    on conflict (lower(name), coalesce(phone, ''), coalesce(district, '')) do nothing
    returning 1
  )
  select count(*) into v_added from added;
  perform public.admin_log('lead.import', 'farm_lead', null, jsonb_build_object('rows', v_total, 'added', v_added));
  return jsonb_build_object('added', v_added, 'skipped', v_total - v_added);
end;
$$;
revoke execute on function public.admin_import_leads(jsonb) from public, anon;
grant execute on function public.admin_import_leads(jsonb) to authenticated;

-- Counts for the top of the page (one small row per status / division).
create or replace function public.admin_lead_counts()
returns table (division text, status text, farms bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select l.division, l.status, count(*)
    from public.farm_leads l
   where public.is_super_admin()
   group by l.division, l.status;
$$;
revoke execute on function public.admin_lead_counts() from public, anon;
grant execute on function public.admin_lead_counts() to authenticated;
