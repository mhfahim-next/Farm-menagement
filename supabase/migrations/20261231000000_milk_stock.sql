-- Milk in stock: what was left yesterday + milk recorded today - sold - used at
-- home, given to calves or thrown away. Run once in the Supabase SQL editor
-- (after 20261230000000_cash_balance.sql). The website works without it.
-- Nothing changes for a farm until it starts its milk stock; from then on the
-- database refuses to sell or use more milk than there is.

-- Litres in the fridge on the morning the farm started counting. One per farm.
create table public.milk_stock_openings (
  id          uuid primary key default gen_random_uuid(),
  farm_id     uuid not null unique references public.farms (id) on delete cascade,
  start_date  date not null,
  litres      numeric(10, 2) not null check (litres between 0 and 1000000),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Milk that left without being sold, and the difference found when the milk is
-- measured (can be negative).
create table public.milk_stock_entries (
  id          uuid primary key default gen_random_uuid(),
  farm_id     uuid not null references public.farms (id) on delete cascade,
  entry_date  date not null default current_date,
  kind        text not null check (kind in ('home', 'calf', 'waste', 'count')),
  litres      numeric(10, 2) not null check (litres <> 0 and (kind = 'count' or litres > 0)),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index milk_stock_entries_farm_idx on public.milk_stock_entries (farm_id, entry_date);

-- Litres in a milk sale (a litre of milk weighs about 1.03 kg).
create function public.milk_sale_litres(p_quantity numeric, p_unit text)
returns numeric
language sql
immutable
set search_path = ''
as $$ select case p_unit when 'kg' then round(p_quantity / 1.03, 2) else p_quantity end $$;

-- One row per farm and day on which milk came or went.
create view public.milk_stock_days with (security_invoker = true) as
select x.farm_id, x.day,
       sum(x.made)::numeric(12, 3) as made,
       sum(x.sold)::numeric(12, 3) as sold,
       sum(x.used)::numeric(12, 3) as used,
       sum(x.counted)::numeric(12, 3) as counted
  from (select m.farm_id, m.record_date as day, m.quantity_liters as made, 0::numeric as sold, 0::numeric as used, 0::numeric as counted
          from public.milk_records m
        union all
        select s.farm_id, s.sale_date, 0, public.milk_sale_litres(s.quantity, s.unit), 0, 0
          from public.sales s where s.product = 'milk'
        union all
        select e.farm_id, e.entry_date, 0, 0, case when e.kind <> 'count' then e.litres else 0 end, case when e.kind = 'count' then e.litres else 0 end
          from public.milk_stock_entries e) x
 group by x.farm_id, x.day;
revoke all on public.milk_stock_days from anon;
grant select on public.milk_stock_days to authenticated;

-- How a saved row changes the stock: + more milk, - less.
create function public.milk_stock_change(p_table text, j jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case p_table
    when 'milk_records' then (j ->> 'quantity_liters')::numeric
    when 'sales' then case when j ->> 'product' = 'milk' then -public.milk_sale_litres((j ->> 'quantity')::numeric, j ->> 'unit') else 0 end
    else case when j ->> 'kind' = 'count' then 1 else -1 end * (j ->> 'litres')::numeric
  end
$$;

-- After a change: no evening from that day on may end below zero. Only changes
-- that leave less milk are checked, once for the whole statement.
create function public.check_milk_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_col  text := case tg_table_name when 'milk_records' then 'record_date' when 'sales' then 'sale_date' else 'entry_date' end;
  v_rows jsonb;   -- [{farm, day, litres}]
  v_farm uuid;
  v_open public.milk_stock_openings;
  v_low  numeric;
  v_left numeric;
begin
  -- Rows removed along with their farm or animal.
  if pg_trigger_depth() > 1 then return null; end if;

  if tg_op = 'INSERT' then
    select jsonb_agg(jsonb_build_object('farm', j ->> 'farm_id', 'day', j ->> v_col, 'litres', public.milk_stock_change(tg_table_name, j)))
      into v_rows from (select to_jsonb(n) as j from new_rows n) a;
  elsif tg_op = 'DELETE' then
    select jsonb_agg(jsonb_build_object('farm', j ->> 'farm_id', 'day', j ->> v_col, 'litres', -public.milk_stock_change(tg_table_name, j)))
      into v_rows from (select to_jsonb(o) as j from old_rows o) a;
  else
    select jsonb_agg(jsonb_build_object('farm', j ->> 'farm_id', 'day', j ->> v_col, 'litres', k * public.milk_stock_change(tg_table_name, j)))
      into v_rows from (select to_jsonb(n) as j, 1 as k from new_rows n union all select to_jsonb(o), -1 from old_rows o) a;
  end if;
  if v_rows is null then return null; end if;

  for v_farm in select distinct (r ->> 'farm')::uuid from jsonb_array_elements(v_rows) r loop
    -- Locked, so two sales at the same moment can't both take the last litres.
    select * into v_open from public.milk_stock_openings where farm_id = v_farm for update;
    continue when not found;
    with change as (
      select (r ->> 'day')::date as day, sum((r ->> 'litres')::numeric) as d
        from jsonb_array_elements(v_rows) r
       where (r ->> 'farm')::uuid = v_farm and (r ->> 'day')::date >= v_open.start_date
       group by 1
    ), moved as (
      select s.day, s.made - s.sold - s.used + s.counted as n
        from public.milk_stock_days s where s.farm_id = v_farm and s.day >= v_open.start_date
    ), run as (
      select v_open.litres + sum(coalesce(m.n, 0)) over (order by day) as bal,
             sum(coalesce(c.d, 0)) over (order by day) as cd
        from moved m full join change c using (day)
    )
    select min(bal), min(bal - cd) into v_low, v_left from run where cd < 0;
    if v_low < 0 then
      if tg_table_name = 'milk_records' then
        raise exception 'MILK_USED:%', round(-v_low, 2) using errcode = '23514';
      end if;
      raise exception 'MILK_LEFT:%', round(greatest(v_left, 0), 2) using errcode = '23514';
    end if;
  end loop;
  return null;
end;
$$;

-- Starting (or starting again): what was sold since then must fit.
create function public.check_milk_opening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_low numeric;
begin
  select min(bal) into v_low
    from (select new.litres + sum(s.made - s.sold - s.used + s.counted) over (order by s.day) as bal
            from public.milk_stock_days s where s.farm_id = new.farm_id and s.day >= new.start_date) x;
  if v_low < 0 then
    raise exception 'MILK_SHORT:%', round(-v_low, 2) using errcode = '23514';
  end if;
  return null;
end;
$$;
create trigger check_milk_opening after insert or update on public.milk_stock_openings
  for each row execute function public.check_milk_opening();
revoke execute on function public.check_milk_stock(), public.check_milk_opening() from public, anon, authenticated;
revoke execute on function public.milk_stock_change(text, jsonb), public.milk_sale_litres(numeric, text) from public, anon;
grant execute on function public.milk_sale_litres(numeric, text) to authenticated;

create trigger check_not_future before insert or update on public.milk_stock_openings
  for each row execute function public.check_not_future('start_date');
create trigger check_not_future before insert or update on public.milk_stock_entries
  for each row execute function public.check_not_future('entry_date');

do $$
declare
  t text;
  reader text := 'public.has_farm_role(farm_id, array[''owner'', ''manager'', ''worker'', ''viewer''])';
  staff text := 'public.has_farm_role(farm_id, array[''owner'', ''manager'', ''worker''])';
  mgr text := 'public.has_farm_role(farm_id, array[''owner'', ''manager''])';
begin
  foreach t in array array['milk_records', 'sales', 'milk_stock_entries'] loop
    execute format('create trigger check_milk_stock_ins after insert on public.%I referencing new table as new_rows for each statement execute function public.check_milk_stock()', t);
    execute format('create trigger check_milk_stock_upd after update on public.%I referencing old table as old_rows new table as new_rows for each statement execute function public.check_milk_stock()', t);
    execute format('create trigger check_milk_stock_del after delete on public.%I referencing old table as old_rows for each statement execute function public.check_milk_stock()', t);
  end loop;

  foreach t in array array['milk_stock_openings', 'milk_stock_entries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (%s)', t || ': staff read', t, reader);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': insert', t, case t when 'milk_stock_entries' then staff else mgr end);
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
