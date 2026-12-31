-- Two corrections to the sums behind the reports. Nothing saved is changed.
-- 1. Milk sold by the kilogram counts as milk sold (a litre weighs 1.03 kg), like
--    in the milk stock; it was left out of the monthly figures and of each cow's milk.
-- 2. View-only members can open the profit of each animal again.
-- Run once in the Supabase SQL editor (after 20270103000000_dashboard_layouts.sql).

create or replace function public.farm_monthly_summary(p_farm uuid, p_from date, p_to date)
returns table (
  month date,
  milk_litres numeric, eggs_collected numeric, eggs_broken numeric, layer_feed_kg numeric,
  dairy_income numeric, dairy_expense numeric, layer_income numeric, layer_expense numeric,
  general_income numeric, general_expense numeric,
  dairy_feed_expense numeric, layer_feed_expense numeric,
  milk_sold_litres numeric, milk_sales_amount numeric, eggs_sold numeric, egg_sales_amount numeric,
  other_expense numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with months as (
    select generate_series(date_trunc('month', p_from), date_trunc('month', p_to), interval '1 month')::date as month
  ),
  milk as (
    select date_trunc('month', record_date)::date m, sum(quantity_liters) v
      from public.milk_records where farm_id = p_farm and record_date between p_from and p_to group by 1
  ),
  eggs as (
    select date_trunc('month', l.log_date)::date m, sum(l.eggs_collected) c, sum(l.eggs_broken) b, sum(coalesce(l.feed_kg, 0)) feed
      from public.flock_daily_logs l join public.flocks f on f.id = l.flock_id
     where l.farm_id = p_farm and f.kind = 'layer' and l.log_date between p_from and p_to group by 1
  ),
  money as (
    select date_trunc('month', txn_date)::date m,
           sum(amount) filter (where module = 'dairy' and txn_type = 'income') di,
           sum(amount) filter (where module = 'dairy' and txn_type = 'expense') de,
           sum(amount) filter (where module = 'layer' and txn_type = 'income') li,
           sum(amount) filter (where module = 'layer' and txn_type = 'expense') le,
           sum(amount) filter (where module = 'general' and txn_type = 'income') gi,
           sum(amount) filter (where module = 'general' and txn_type = 'expense') ge,
           sum(amount) filter (where module = 'dairy' and txn_type = 'expense' and category = 'Feed') df,
           sum(amount) filter (where module = 'layer' and txn_type = 'expense' and category = 'Feed') lf,
           sum(amount) filter (where module in ('fattening', 'goat', 'broiler') and txn_type = 'expense') oe
      from public.finance_ledger where farm_id = p_farm and txn_date between p_from and p_to group by 1
  ),
  sold as (
    select date_trunc('month', sale_date)::date m,
           sum(public.milk_sale_litres(quantity, unit)) filter (where product = 'milk') ml,
           sum(amount) filter (where product = 'milk') ma,
           sum(quantity * case unit when 'piece' then 1 when 'hali' then 4 when 'dozen' then 12 when 'tray' then 30 end)
             filter (where product = 'eggs' and unit in ('piece', 'hali', 'dozen', 'tray')) es,
           sum(amount) filter (where product = 'eggs' and unit in ('piece', 'hali', 'dozen', 'tray')) ea
      from public.sales where farm_id = p_farm and sale_date between p_from and p_to group by 1
  )
  select mo.month,
         coalesce(milk.v, 0), coalesce(eggs.c, 0), coalesce(eggs.b, 0), coalesce(eggs.feed, 0),
         coalesce(money.di, 0), coalesce(money.de, 0), coalesce(money.li, 0), coalesce(money.le, 0),
         coalesce(money.gi, 0), coalesce(money.ge, 0), coalesce(money.df, 0), coalesce(money.lf, 0),
         coalesce(sold.ml, 0), coalesce(sold.ma, 0), coalesce(sold.es, 0), coalesce(sold.ea, 0),
         coalesce(money.oe, 0)
    from months mo
    left join milk on milk.m = mo.month
    left join eggs on eggs.m = mo.month
    left join money on money.m = mo.month
    left join sold on sold.m = mo.month
   order by mo.month;
$$;

create or replace function public.animal_profit_data(p_farm uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v jsonb;
begin
  -- Money is for owners, managers, workers and view-only members (not vets); RLS still applies to every read.
  if not public.has_farm_role(p_farm, array['owner', 'manager', 'worker', 'viewer']) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;

  with animals as (
    select c.id, c.tag_number, c.name, c.category, c.status, c.species, c.is_fattening,
           c.purchase_price, c.purchase_date,
           coalesce(c.purchase_date, c.date_of_birth, c.created_at::date) as joined,
           (select max(s.sale_date) from public.sales s where s.cattle_id = c.id and s.product = 'animal') as sold_on,
           case when c.status <> 'active' then coalesce(c.left_on, c.updated_at::date) end as gone_on
      from public.cattle c
     where c.farm_id = p_farm and c.deleted_at is null
  ),
  milk as (
    select cattle_id, sum(quantity_liters) litres
      from public.milk_records
     where farm_id = p_farm and record_date between p_from and p_to
     group by cattle_id
  ),
  health as (
    select cattle_id, sum(cost) cost from public.health_records
     where farm_id = p_farm and record_date between p_from and p_to and cost > 0 group by cattle_id
  ),
  breeding as (
    select cattle_id, sum(cost) cost from public.breeding_events
     where farm_id = p_farm and event_date between p_from and p_to and cost > 0 group by cattle_id
  ),
  sold as (
    select cattle_id, sum(amount) amount from public.sales
     where farm_id = p_farm and product = 'animal' and cattle_id is not null and sale_date between p_from and p_to
     group by cattle_id
  ),
  -- Each section's spending in the period, without costs already booked to one animal.
  spend as (
    select module, sum(amount) amount
      from public.finance_ledger
     where farm_id = p_farm and txn_type = 'expense' and txn_date between p_from and p_to
       and source not in ('health', 'breeding')
     group by module
  ),
  milk_sales as (
    select sum(public.milk_sale_litres(quantity, unit)) litres, sum(amount) amount
      from public.sales
     where farm_id = p_farm and product = 'milk' and sale_date between p_from and p_to
  )
  select jsonb_build_object(
    'animals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'tag_number', a.tag_number, 'name', a.name, 'category', a.category, 'status', a.status,
        'species', a.species, 'is_fattening', a.is_fattening,
        'purchase_price', case when a.purchase_date between p_from and p_to then a.purchase_price end,
        'joined', a.joined, 'left', coalesce(a.sold_on, a.gone_on),
        'milk_litres', coalesce(m.litres, 0),
        'direct_cost', coalesce(h.cost, 0) + coalesce(b.cost, 0),
        'sale_amount', coalesce(s.amount, 0)
      ) order by a.tag_number)
      from animals a
      left join milk m on m.cattle_id = a.id
      left join health h on h.cattle_id = a.id
      left join breeding b on b.cattle_id = a.id
      left join sold s on s.cattle_id = a.id
      -- on the farm at some point in the period
      where a.joined <= p_to and coalesce(a.sold_on, a.gone_on, p_to) >= p_from
    ), '[]'::jsonb),
    'spend', coalesce((select jsonb_object_agg(module, amount) from spend), '{}'::jsonb),
    'milk_sold_litres', coalesce((select litres from milk_sales), 0),
    'milk_sales_amount', coalesce((select amount from milk_sales), 0),
    'milk_rate', (select avg(milk_rate) from public.buyers where farm_id = p_farm and not archived and milk_rate > 0)
  ) into v;
  return v;
end;
$$;

notify pgrst, 'reload schema';
