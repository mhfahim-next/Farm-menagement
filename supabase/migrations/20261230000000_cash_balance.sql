-- Money in hand: what the farm had at the start of a day, what came in and went
-- out, and what was left. Run once in the Supabase SQL editor (after
-- 20261229000000_bug_fixes.sql). The website works without it; the "money in
-- hand" part shows once it has been run.

-- What the farm had in hand on the morning it started counting. One per farm.
create table public.cash_openings (
  id          uuid primary key default gen_random_uuid(),
  farm_id     uuid not null unique references public.farms (id) on delete cascade,
  start_date  date not null,
  amount      numeric(14, 2) not null check (amount between -999999999 and 999999999),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Money that is neither income nor expense: the owner puts some in or takes some
-- out, and the difference found when the money is counted (can be negative).
create table public.cash_entries (
  id          uuid primary key default gen_random_uuid(),
  farm_id     uuid not null references public.farms (id) on delete cascade,
  entry_date  date not null default current_date,
  kind        text not null check (kind in ('put', 'take', 'count')),
  amount      numeric(14, 2) not null check (amount <> 0 and (kind = 'count' or amount > 0)),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index cash_entries_farm_idx on public.cash_entries (farm_id, entry_date);

-- Every time money changed hands: + came in, - went out. A sale or purchase on
-- credit counts only what was paid then; the rest counts on the day it is paid.
create view public.cash_ledger with (security_invoker = true) as
select l.farm_id, l.txn_date as cash_date,
       (case l.txn_type when 'income' then l.amount else -l.amount end)::numeric(14, 2) as amount,
       l.source, l.category, l.description, l.source_id
  from public.finance_ledger l
 where l.source not in ('sale', 'inventory')
union all
select s.farm_id, s.sale_date, s.paid_amount::numeric(14, 2), 'sale', s.product, b.name, s.id
  from public.sales s
  left join public.buyers b on b.id = s.buyer_id
 where s.paid_amount > 0
union all
select p.farm_id, p.pay_date, p.amount::numeric(14, 2), 'buyer_payment', null, b.name, p.id
  from public.buyer_payments p
  left join public.buyers b on b.id = p.buyer_id
union all
select m.farm_id, m.move_date,
       (case m.move_type when 'return' then 1 else -1 end * coalesce(m.paid_amount, m.total_cost))::numeric(14, 2),
       case m.move_type when 'return' then 'inventory_return' else 'inventory' end, null, i.name, m.id
  from public.inventory_moves m
  join public.inventory_items i on i.id = m.item_id
 where m.move_type in ('purchase', 'return') and coalesce(m.paid_amount, m.total_cost) > 0
union all
select p.farm_id, p.pay_date, (-p.amount)::numeric(14, 2), 'supplier_payment', null, s.name, p.id
  from public.supplier_payments p
  join public.suppliers s on s.id = p.supplier_id
union all
select e.farm_id, e.entry_date, (case e.kind when 'take' then -e.amount else e.amount end)::numeric(14, 2),
       'cash_' || e.kind, null, e.notes, e.id
  from public.cash_entries e;

-- Money in hand on the morning of p_day (null: not set up, or before the start).
create function public.cash_balance(p_farm uuid, p_day date)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select o.amount + coalesce((select sum(l.amount) from public.cash_ledger l
                               where l.farm_id = p_farm and l.cash_date >= o.start_date and l.cash_date < p_day), 0)
    from public.cash_openings o
   where o.farm_id = p_farm and o.start_date <= p_day;
$$;
revoke execute on function public.cash_balance(uuid, date) from public, anon;
grant execute on function public.cash_balance(uuid, date) to authenticated;
revoke all on public.cash_ledger from anon;
grant select on public.cash_ledger to authenticated;

create trigger check_not_future before insert or update on public.cash_openings
  for each row execute function public.check_not_future('start_date');
create trigger check_not_future before insert or update on public.cash_entries
  for each row execute function public.check_not_future('entry_date');

-- Access: everyone on the farm's money pages reads; staff write entries; only
-- owners and managers set the starting amount and delete.
do $$
declare
  t text;
  reader text := 'public.has_farm_role(farm_id, array[''owner'', ''manager'', ''worker'', ''viewer''])';
  staff text := 'public.has_farm_role(farm_id, array[''owner'', ''manager'', ''worker''])';
  mgr text := 'public.has_farm_role(farm_id, array[''owner'', ''manager''])';
begin
  foreach t in array array['cash_openings', 'cash_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', t || ': staff read', t, reader);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': insert', t, case t when 'cash_entries' then staff else mgr end);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': managers update', t, mgr, mgr);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': managers delete', t, mgr);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    if to_regprocedure('public.log_farm_activity()') is not null then
      execute format('create trigger %I after insert on public.%I referencing new table as new_rows for each statement execute function public.log_farm_activity()', t || '_activity_ins', t);
      execute format('create trigger %I after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function public.log_farm_activity()', t || '_activity_upd', t);
      execute format('create trigger %I after delete on public.%I referencing old table as old_rows for each statement execute function public.log_farm_activity()', t || '_activity_del', t);
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
