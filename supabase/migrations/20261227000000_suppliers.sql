-- =====================================================================
-- Suppliers: who stock is bought from, what is still owed to them, and the
-- payments made against it. The mirror of buyers / buyer_payments.
--
-- A purchase is an expense in full on the day it is bought (finance_ledger is
-- unchanged), so paying a due later is NOT another expense.
-- Same access as stock: owner/manager/worker write, viewer reads,
-- owner/manager delete, vets nothing.
-- =====================================================================

create table public.suppliers (
  id           uuid primary key default gen_random_uuid(),
  farm_id      uuid not null references public.farms (id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 80),
  phone        text check (phone is null or char_length(phone) <= 20),
  -- Owed from before the app was used (negative = paid in advance).
  opening_due  numeric(14, 2) not null default 0,
  notes        text check (notes is null or char_length(notes) <= 500),
  archived     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index suppliers_name_idx on public.suppliers (farm_id, lower(trim(name)));
create trigger set_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();

-- The free-text `supplier` stays: apps already on phones still send it.
alter table public.inventory_moves
  add column supplier_id uuid references public.suppliers (id),
  -- Paid on the spot; the rest is owed. Null = paid in full (older entries and older apps).
  add column paid_amount numeric(14, 2),
  add constraint inventory_moves_purchase_only_check
    check (move_type = 'purchase' or (supplier_id is null and paid_amount is null)),
  add constraint inventory_moves_paid_range_check
    check (paid_amount is null or (total_cost is not null and paid_amount >= 0 and paid_amount <= total_cost)),
  -- A purchase on credit must name the supplier.
  add constraint inventory_moves_credit_check
    check (supplier_id is not null or paid_amount is null or paid_amount = total_cost);
create index inventory_moves_supplier_idx on public.inventory_moves (supplier_id, move_date desc) where supplier_id is not null;

create table public.supplier_payments (
  id           uuid primary key default gen_random_uuid(),
  farm_id      uuid not null references public.farms (id) on delete cascade,
  supplier_id  uuid not null references public.suppliers (id) on delete cascade,
  pay_date     date not null default current_date,
  amount       numeric(14, 2) not null check (amount > 0),
  method       text not null default 'cash' check (method in ('cash', 'bkash', 'nagad', 'rocket', 'bank', 'other')),
  notes        text check (notes is null or char_length(notes) <= 500),
  created_by   uuid default auth.uid() references auth.users (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index supplier_payments_supplier_idx on public.supplier_payments (supplier_id, pay_date desc);
create index supplier_payments_farm_idx on public.supplier_payments (farm_id);

-- ---------------------------------------------------------------------
-- Suppliers from the names already written on purchases. Those purchases
-- keep paid_amount null (paid in full), so nobody starts with a false due.
-- User triggers are off so this doesn't fill every farm's activity log.
-- ---------------------------------------------------------------------
insert into public.suppliers (farm_id, name)
select distinct on (farm_id, lower(trim(supplier))) farm_id, trim(supplier)
  from public.inventory_moves
 where move_type = 'purchase' and trim(coalesce(supplier, '')) <> ''
 order by farm_id, lower(trim(supplier)), created_at desc;

alter table public.inventory_moves disable trigger user;
update public.inventory_moves m
   set supplier_id = s.id
  from public.suppliers s
 where s.farm_id = m.farm_id and m.move_type = 'purchase' and lower(trim(m.supplier)) = lower(trim(s.name));
alter table public.inventory_moves enable trigger user;

-- ---------------------------------------------------------------------
-- The supplier must be on the same farm; a purchase that only has a name
-- (older apps) is linked to the supplier of that name, if there is one.
-- ---------------------------------------------------------------------
create or replace function public.check_supplier()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'inventory_moves' and new.supplier_id is null then
    if new.move_type = 'purchase' and trim(coalesce(new.supplier, '')) <> '' then
      select id into new.supplier_id from public.suppliers
       where farm_id = new.farm_id and lower(trim(name)) = lower(trim(new.supplier));
    end if;
  elsif not exists (select 1 from public.suppliers where id = new.supplier_id and farm_id = new.farm_id) then
    raise exception 'Unknown supplier.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_supplier() from public, anon, authenticated;
create trigger check_supplier before insert or update of supplier_id, supplier, farm_id on public.inventory_moves
  for each row execute function public.check_supplier();
create trigger check_supplier before insert or update on public.supplier_payments
  for each row execute function public.check_supplier();

-- What the farm owes each supplier (negative = paid in advance).
create view public.supplier_balances with (security_invoker = true) as
select s.*,
       coalesce(m.total, 0) as total_bought,
       coalesce(m.paid, 0) + coalesce(p.total, 0) as total_paid,
       s.opening_due + coalesce(m.total, 0) - coalesce(m.paid, 0) - coalesce(p.total, 0) as due,
       m.last_purchase,
       p.last_payment
  from public.suppliers s
  left join (select supplier_id, sum(total_cost) total, sum(coalesce(paid_amount, total_cost)) paid, max(move_date) last_purchase
               from public.inventory_moves where supplier_id is not null group by supplier_id) m on m.supplier_id = s.id
  left join (select supplier_id, sum(amount) total, max(pay_date) last_payment
               from public.supplier_payments group by supplier_id) p on p.supplier_id = s.id;

-- ---------------------------------------------------------------------
-- Access, and the farm activity log.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
  reader text := 'public.has_farm_role(farm_id, array[''owner'', ''manager'', ''worker'', ''viewer''])';
  staff text := 'public.has_farm_role(farm_id, array[''owner'', ''manager'', ''worker''])';
  mgr text := 'public.has_farm_role(farm_id, array[''owner'', ''manager''])';
begin
  foreach t in array array['suppliers', 'supplier_payments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', t || ': staff read', t, reader);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': staff insert', t, staff);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': staff update', t, staff, staff);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': managers delete', t, mgr);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);

    if to_regprocedure('public.log_farm_activity()') is not null then
      execute format(
        'create trigger %I after insert on public.%I referencing new table as new_rows
           for each statement execute function public.log_farm_activity()', t || '_activity_ins', t);
      execute format(
        'create trigger %I after update on public.%I referencing old table as old_rows new table as new_rows
           for each statement execute function public.log_farm_activity()', t || '_activity_upd', t);
      execute format(
        'create trigger %I after delete on public.%I referencing old table as old_rows
           for each statement execute function public.log_farm_activity()', t || '_activity_del', t);
    end if;
  end loop;
end;
$$;
revoke all on public.supplier_balances from anon;
grant select on public.supplier_balances to authenticated;
