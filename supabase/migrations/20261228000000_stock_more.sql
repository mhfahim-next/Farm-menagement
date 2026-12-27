-- =====================================================================
-- More for the stock section (run after 20261227000000_suppliers.sql):
--   1. Purchases: several items on one receipt, a photo of it, and (all
--      optional) the day the due is to be paid and the expiry date.
--   2. Goods returned to a supplier: off the stock, off the due, and off
--      the expense.
--   3. Medicine and vaccines given to an animal can come off the stock.
--   4. The cattle's daily feed can come off the stock. It is only taken by
--      itself when the farm's owner has said so.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1 + 2. Purchases and returns
-- ---------------------------------------------------------------------
alter table public.inventory_moves
  add column due_date date,
  add column expiry_date date,
  -- Lines bought together share this id.
  add column receipt_id uuid,
  -- In the private "receipts" bucket: <farm id>/<file>.
  add column photo_path text check (photo_path is null or char_length(photo_path) <= 200),
  add column health_id uuid unique references public.health_records (id) on delete cascade,
  -- Set on the cattle's daily feed: taken by a person, or by the daily job.
  add column source text check (source is null or source in ('cattle_feed', 'cattle_feed_auto'));

-- One entry per item and day, so the same day's feed is never taken twice.
create unique index inventory_moves_cattle_feed_idx on public.inventory_moves (item_id, move_date) where source is not null;

-- The rules that mention the kind of entry are written again with 'return'.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.inventory_moves'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%move_type%' loop
    execute format('alter table public.inventory_moves drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.inventory_moves
  add constraint inventory_moves_type_check check (move_type in ('purchase', 'use', 'adjust', 'return')),
  add constraint inventory_moves_positive_check check (move_type = 'adjust' or quantity > 0),
  add constraint inventory_moves_money_check
    check (move_type in ('purchase', 'return') or (unit_cost is null and total_cost is null and supplier_id is null and paid_amount is null)),
  add constraint inventory_moves_purchase_dates_check
    check (move_type = 'purchase' or (due_date is null and expiry_date is null)),
  add constraint inventory_moves_source_use_check check (source is null or move_type = 'use');

create or replace view public.inventory_stock with (security_invoker = true) as
select i.*,
       coalesce(sum(case m.move_type when 'purchase' then m.quantity when 'use' then -m.quantity when 'return' then -m.quantity else m.quantity end), 0) as on_hand,
       coalesce(sum(m.quantity) filter (where m.move_type = 'purchase'), 0) as purchased,
       sum(m.total_cost) filter (where m.move_type = 'purchase' and m.total_cost is not null)
         / nullif(sum(m.quantity) filter (where m.move_type = 'purchase' and m.total_cost is not null), 0) as avg_cost,
       coalesce(sum(m.quantity) filter (where m.move_type = 'use' and m.move_date > current_date - 30), 0) as used_30d,
       max(m.move_date) filter (where m.move_type = 'purchase') as last_purchase
  from public.inventory_items i
  left join public.inventory_moves m on m.item_id = i.id
 group by i.id;

-- For a return, total_cost is what the goods were worth and paid_amount the
-- money handed back (null = all of it); the rest comes off what is owed.
create or replace view public.supplier_balances with (security_invoker = true) as
select s.*,
       coalesce(m.total, 0) as total_bought,
       coalesce(m.paid, 0) + coalesce(p.total, 0) as total_paid,
       s.opening_due + coalesce(m.total, 0) - coalesce(m.paid, 0) - coalesce(p.total, 0) as due,
       m.last_purchase,
       p.last_payment
  from public.suppliers s
  left join (select supplier_id,
                    sum(case move_type when 'return' then -total_cost else total_cost end) total,
                    sum(case move_type when 'return' then -1 else 1 end * coalesce(paid_amount, total_cost)) paid,
                    max(move_date) filter (where move_type = 'purchase') last_purchase
               from public.inventory_moves where supplier_id is not null group by supplier_id) m on m.supplier_id = s.id
  left join (select supplier_id, sum(amount) total, max(pay_date) last_payment
               from public.supplier_payments group by supplier_id) p on p.supplier_id = s.id;

-- A return takes its value off the expenses (a negative expense on its date).
create or replace view public.finance_ledger with (security_invoker = true) as
 select t.farm_id, t.txn_date, t.txn_type, t.module, t.category, t.amount, t.description,
        'manual'::text as source, t.id as source_id, null::uuid as ref_id, t.quantity, t.unit_price
   from public.transactions t
union all
 select h.farm_id, h.record_date, 'expense'::text,
        case when c.species in ('goat', 'sheep') then 'goat' when c.is_fattening then 'fattening' else 'dairy' end,
        'Medicine & vet'::text, h.cost, coalesce(h.product, h.description),
        'health'::text, h.id, h.cattle_id, null::numeric, null::numeric
   from public.health_records h
   left join public.cattle c on c.id = h.cattle_id
  where h.cost is not null and h.cost > 0
union all
 select b.farm_id, b.event_date, 'expense'::text,
        case when c.species in ('goat', 'sheep') then 'goat' else 'dairy' end,
        'Breeding & AI'::text, b.cost, coalesce(b.bull_or_semen, b.event_type),
        'breeding'::text, b.id, b.cattle_id, null::numeric, null::numeric
   from public.breeding_events b
   left join public.cattle c on c.id = b.cattle_id
  where b.cost is not null and b.cost > 0
union all
 select fh.farm_id, fh.record_date, 'expense'::text,
        case when fl.kind in ('broiler', 'sonali') then 'broiler' else 'layer' end,
        'Medicine & vet'::text, fh.cost, fh.product,
        'flock_health'::text, fh.id, fh.flock_id, null::numeric, null::numeric
   from public.flock_health_records fh
   left join public.flocks fl on fl.id = fh.flock_id
  where fh.cost is not null and fh.cost > 0
union all
 select p.farm_id, p.paid_on, 'expense'::text,
        case s.module when 'dairy' then 'dairy' when 'layer' then 'layer' else 'general' end,
        'Labour'::text, p.amount, s.name,
        'salary'::text, p.id, p.staff_id, null::numeric, null::numeric
   from public.staff_payments p
   join public.staff s on s.id = p.staff_id and s.farm_id = p.farm_id
union all
 select m.farm_id, m.move_date, 'expense'::text, i.module,
        case i.kind when 'feed' then 'Feed' when 'supplement' then 'Feed'
                    when 'medicine' then 'Medicine & vet' when 'vaccine' then 'Medicine & vet'
                    else 'Other expense' end,
        (case m.move_type when 'return' then -m.total_cost else m.total_cost end)::numeric(12, 2), i.name,
        'inventory'::text, m.id, m.item_id, m.quantity, m.unit_cost
   from public.inventory_moves m
   join public.inventory_items i on i.id = m.item_id
  where m.move_type in ('purchase', 'return') and m.total_cost is not null and m.total_cost > 0
union all
 select s.farm_id, s.sale_date, 'income'::text, s.module,
        case s.product when 'milk' then 'Milk sales' when 'eggs' then 'Egg sales'
                       when 'animal' then 'Animal sales' when 'birds' then 'Bird sales'
                       when 'manure' then 'Manure sales' else 'Other income' end,
        s.amount::numeric(12, 2), b.name,
        'sale'::text, s.id, s.buyer_id, s.quantity, s.unit_price
   from public.sales s
   left join public.buyers b on b.id = s.buyer_id;

-- Photos of receipts: private, only the farm's own people can see them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.can_use_receipt(p_name text, p_roles text[])
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(
    (storage.foldername(p_name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and public.has_farm_role(((storage.foldername(p_name))[1])::uuid, p_roles),
    false
  );
$$;
revoke execute on function public.can_use_receipt(text, text[]) from public, anon;
grant execute on function public.can_use_receipt(text, text[]) to authenticated;

create policy "receipts: staff read" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.can_use_receipt(name, array['owner', 'manager', 'worker', 'viewer']));
create policy "receipts: staff upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.can_use_receipt(name, array['owner', 'manager', 'worker']));
create policy "receipts: staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and public.can_use_receipt(name, array['owner', 'manager', 'worker']));

-- ---------------------------------------------------------------------
-- 3. Medicine given to an animal, off the stock. Kept in step when the
--    record changes; deleted with it.
-- ---------------------------------------------------------------------
alter table public.health_records
  add column stock_item_id uuid references public.inventory_items (id) on delete set null,
  add column stock_qty numeric(14, 3) check (stock_qty is null or stock_qty > 0);

create or replace function public.check_health_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stock_item_id is null then
    new.stock_qty := null;
    return new;
  end if;
  if tg_op = 'UPDATE' and new.stock_item_id is not distinct from old.stock_item_id and new.stock_qty is not distinct from old.stock_qty then
    return new;
  end if;
  -- Vets write health records but have no access to the stock.
  if auth.uid() is not null and not public.has_farm_role(new.farm_id, array['owner', 'manager', 'worker']) then
    raise exception 'Only the farm''s staff can take from the stock.' using errcode = '42501';
  end if;
  if new.stock_qty is null then
    raise exception 'Enter how much was taken from the stock.' using errcode = '23514';
  end if;
  if not exists (select 1 from public.inventory_items where id = new.stock_item_id and farm_id = new.farm_id) then
    raise exception 'Unknown stock item.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_health_stock() from public, anon, authenticated;
create trigger check_health_stock before insert or update on public.health_records
  for each row execute function public.check_health_stock();

create or replace function public.sync_health_stock_use()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stock_item_id is null then
    if tg_op = 'UPDATE' then
      delete from public.inventory_moves where health_id = new.id;
    end if;
    return null;
  end if;
  insert into public.inventory_moves (farm_id, item_id, move_date, move_type, quantity, module, health_id, created_by)
  select new.farm_id, i.id, new.record_date, 'use', new.stock_qty, i.module, new.id, auth.uid()
    from public.inventory_items i where i.id = new.stock_item_id
  on conflict (health_id) do update set
    item_id = excluded.item_id, move_date = excluded.move_date, quantity = excluded.quantity, module = excluded.module;
  return null;
end;
$$;
revoke execute on function public.sync_health_stock_use() from public, anon, authenticated;
create trigger sync_health_stock_use after insert or update of stock_item_id, stock_qty, record_date on public.health_records
  for each row execute function public.sync_health_stock_use();

-- ---------------------------------------------------------------------
-- 4. The cattle's daily feed from the stock. Only the owner can write this,
--    so only the owner can allow feed to be taken without anyone pressing.
-- ---------------------------------------------------------------------
create table public.cattle_feed_stock (
  farm_id      uuid primary key references public.farms (id) on delete cascade,
  -- [{ "item_id": uuid, "part": "concentrate" | "straw" | "green", "share": percent }]
  links        jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array' and length(links::text) <= 8000),
  auto         boolean not null default false,
  approved_by  uuid references auth.users (id) on delete set null,
  approved_at  timestamptz,
  -- The last day the daily job looked at; a day is never done twice.
  last_day     date,
  updated_at   timestamptz not null default now()
);

create or replace function public.stamp_cattle_feed_stock()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if not new.auto then
    new.approved_by := null;
    new.approved_at := null;
  elsif tg_op = 'INSERT' or not old.auto then
    new.approved_by := auth.uid();
    new.approved_at := now();
    -- Starts with the next morning's run; days before the permission are left alone.
    new.last_day := (now() at time zone 'Asia/Dhaka')::date;
  end if;
  return new;
end;
$$;
revoke execute on function public.stamp_cattle_feed_stock() from public, anon, authenticated;
create trigger stamp_cattle_feed_stock before insert or update on public.cattle_feed_stock
  for each row execute function public.stamp_cattle_feed_stock();

alter table public.cattle_feed_stock enable row level security;
create policy "cattle feed stock: staff read" on public.cattle_feed_stock for select to authenticated
  using (public.has_farm_role(farm_id, array['owner', 'manager', 'worker', 'viewer']));
create policy "cattle feed stock: owner insert" on public.cattle_feed_stock for insert to authenticated
  with check (public.has_farm_role(farm_id, array['owner']));
create policy "cattle feed stock: owner update" on public.cattle_feed_stock for update to authenticated
  using (public.has_farm_role(farm_id, array['owner'])) with check (public.has_farm_role(farm_id, array['owner']));
create policy "cattle feed stock: owner delete" on public.cattle_feed_stock for delete to authenticated
  using (public.has_farm_role(farm_id, array['owner']));
revoke all on public.cattle_feed_stock from anon;
grant select, insert, update, delete on public.cattle_feed_stock to authenticated;
