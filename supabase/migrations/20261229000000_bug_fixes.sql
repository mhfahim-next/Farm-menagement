-- Fixes from the full test of December 2026. Run once in the Supabase SQL
-- editor, before the new version of the website goes live (the old version
-- keeps working with it).
--
--  1. A salary raise no longer changes the months before it.
--  2. A further farm gets its owner's plan only while that plan runs, and with the same end date.
--  3. Changing to another paid plan part-way keeps the value of the days left.
--  4. AI prompts given back stay on record, so the monthly limit can't be avoided.
--  5. An animal is sold once; deleting the sale brings it back; animals have a leaving date.
--  6. No dates in the future; no more deaths than birds; no more broken eggs than eggs.
--  7. Super admins can delete a person who recorded things on someone else's farm.
--  8. One sender can't block the contact form for everybody.

-- ---------------------------------------------------------------------
-- 1. Salary history
-- ---------------------------------------------------------------------
-- [{"until": "2026-12", "amount": 10000}]: that salary counted for the months before `until`.
alter table public.staff add column if not exists salary_history jsonb not null default '[]'::jsonb;

create or replace function public.keep_salary_history()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_month text := to_char(now() at time zone 'Asia/Dhaka', 'YYYY-MM');
begin
  -- Null asks for the new salary in every month (the old one was a typing mistake).
  if new.salary_history is null then
    new.salary_history := '[]'::jsonb;
  elsif new.monthly_salary is distinct from old.monthly_salary
    and new.salary_history is not distinct from old.salary_history
    and not exists (select 1 from jsonb_array_elements(old.salary_history) x where x ->> 'until' = v_month)
  then
    new.salary_history := old.salary_history || jsonb_build_object('until', v_month, 'amount', old.monthly_salary);
  end if;
  return new;
end;
$$;
drop trigger if exists keep_salary_history on public.staff;
create trigger keep_salary_history before update on public.staff
  for each row execute function public.keep_salary_history();

-- ---------------------------------------------------------------------
-- 2. Plans of further farms
-- ---------------------------------------------------------------------
create or replace function public.create_farm(
  p_name text,
  p_location text default null,
  p_currency text default 'BDT',
  p_has_dairy boolean default true,
  p_has_layer boolean default true,
  p_has_goat boolean default false,
  p_has_fattening boolean default false,
  p_has_broiler boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_farm_id   uuid;
  v_owned     integer;
  v_cap       integer;
  v_unlimited boolean;
  v_plan      text := 'free';
  v_expires   timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if (select account_type from public.profiles where id = auth.uid()) = 'doctor' then
    raise exception 'DOCTOR_ACCOUNT' using errcode = '42501';
  end if;

  select count(*) into v_owned from public.farms where owner_id = auth.uid();

  if v_owned > 0 then
    -- A plan that has ended counts as Free here.
    select coalesce(bool_or(p.max_farms is null), false), max(p.max_farms)
      into v_unlimited, v_cap
    from public.farms f
    join public.plans p on p.key = case when f.plan_expires_at is null or f.plan_expires_at > now() then f.plan else 'free' end
    where f.owner_id = auth.uid();

    if not v_unlimited and v_owned >= coalesce(v_cap, 1) and not public.is_super_admin() then
      raise exception 'PLAN_LIMIT:farms:%', coalesce(v_cap, 1) using errcode = '23514';
    end if;

    select f.plan, f.plan_expires_at into v_plan, v_expires
    from public.farms f join public.plans p on p.key = f.plan
    where f.owner_id = auth.uid() and (f.plan_expires_at is null or f.plan_expires_at > now())
    order by p.sort_order desc, f.plan_expires_at desc nulls first
    limit 1;
    v_plan := coalesce(v_plan, 'free');
  end if;

  insert into public.farms (name, owner_id, location, currency, has_dairy, has_layer, has_goat, has_fattening, has_broiler, plan, plan_expires_at)
  values (p_name, auth.uid(), p_location, coalesce(p_currency, 'BDT'),
          coalesce(p_has_dairy, false), coalesce(p_has_layer, false), coalesce(p_has_goat, false),
          coalesce(p_has_fattening, false), coalesce(p_has_broiler, false), v_plan, v_expires)
  returning id into v_farm_id;

  insert into public.farm_members (farm_id, user_id, role)
  values (v_farm_id, auth.uid(), 'owner');

  return v_farm_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Paying
-- ---------------------------------------------------------------------
create or replace function public.payment_apply(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.payments;
  f public.farms;
  o public.payments;
  v_start  timestamptz;
  v_credit interval := interval '0';
  v_end    timestamptz;
begin
  select * into p from public.payments where id = p_id for update;
  select * into f from public.farms where id = p.farm_id for update;
  if f.plan = p.plan and f.plan_expires_at is not null and f.plan_expires_at > now() then
    v_start := f.plan_expires_at;
  else
    v_start := now();
    -- Another plan while a paid one still runs: the days left are worth days of
    -- the new plan, by the price of each.
    if f.plan <> p.plan and f.plan_expires_at > now() then
      select * into o from public.payments
       where farm_id = p.farm_id and id <> p.id and status = 'paid' and plan = f.plan
         and currency = p.currency and amount > 0 and period_end > now()
       order by period_end desc limit 1;
      if o.id is not null and p.amount > 0 then
        v_credit := make_interval(secs => round(
          extract(epoch from (least(f.plan_expires_at, o.period_end) - now()))
          * ((o.amount / o.months) / (p.amount / p.months)))::double precision);
      end if;
    end if;
  end if;
  v_end := v_start + make_interval(months => p.months) + v_credit;

  update public.farms set plan = p.plan, plan_expires_at = v_end where id = p.farm_id;
  -- The owner's further farms that run on the same plan until the same day go on with it.
  if f.plan <> 'free' and f.plan_expires_at is not null then
    update public.farms set plan = p.plan, plan_expires_at = v_end
     where owner_id = f.owner_id and id <> f.id and plan = f.plan and plan_expires_at = f.plan_expires_at;
  end if;
  update public.payments
     set status = 'paid', paid_at = now(), period_start = v_start, period_end = v_end
   where id = p_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. AI prompts
-- ---------------------------------------------------------------------
alter table public.ai_usage add column if not exists cancelled boolean not null default false;

create or replace function public.ai_prompts_status(p_farm uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_max  integer;
  v_used integer;
begin
  if auth.uid() is null or not public.is_farm_member(p_farm) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select p.max_ai_prompts into v_max
  from public.farms f join public.plans p on p.key = f.plan
  where f.id = p_farm;
  select count(*) into v_used from public.ai_usage
  where farm_id = p_farm and not cancelled and created_at >= public.ai_month_start();
  return jsonb_build_object('used', v_used, 'max', v_max);
end;
$$;

create or replace function public.ai_use_prompt(p_farm uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max  integer;
  v_used integer;
  v_id   uuid;
begin
  if auth.uid() is null or not public.has_farm_role(p_farm, array['owner', 'manager', 'worker']) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('ai:' || p_farm::text));

  select p.max_ai_prompts into v_max
  from public.farms f join public.plans p on p.key = f.plan
  where f.id = p_farm;

  select count(*) into v_used from public.ai_usage
  where farm_id = p_farm and not cancelled and created_at >= public.ai_month_start();

  if v_max is not null and v_used >= v_max then
    raise exception 'PLAN_LIMIT:ai:%', v_max using errcode = '23514';
  end if;

  insert into public.ai_usage (farm_id, user_id) values (p_farm, auth.uid()) returning id into v_id;
  return v_id;
end;
$$;

-- Gives a prompt back when the AI service failed: only one that was never
-- answered, and at most 10 a month for each farm.
create or replace function public.ai_cancel_prompt(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_farm uuid;
begin
  select farm_id into v_farm from public.ai_usage where id = p_id and user_id = auth.uid();
  if v_farm is null then return; end if;
  perform pg_advisory_xact_lock(hashtext('ai:' || v_farm::text));
  update public.ai_usage
     set cancelled = true
   where id = p_id and created_at > now() - interval '15 minutes' and coalesce(output_tokens, 0) = 0 and not cancelled
     and (select count(*) from public.ai_usage u where u.farm_id = v_farm and u.cancelled and u.created_at >= public.ai_month_start()) < 10;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Animals that left the farm
-- ---------------------------------------------------------------------
alter table public.cattle add column if not exists left_on date;

alter table public.cattle disable trigger user;
update public.cattle c
   set left_on = coalesce(
     (select max(s.sale_date) from public.sales s where s.cattle_id = c.id and s.product = 'animal'),
     (c.updated_at at time zone 'Asia/Dhaka')::date)
 where c.status <> 'active' and c.left_on is null;
alter table public.cattle enable trigger user;

create or replace function public.set_cattle_left_on()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'active' then
    new.left_on := null;
  elsif new.left_on is null then
    new.left_on := (now() at time zone 'Asia/Dhaka')::date;
  end if;
  return new;
end;
$$;
drop trigger if exists set_cattle_left_on on public.cattle;
create trigger set_cattle_left_on before insert or update of status, left_on on public.cattle
  for each row execute function public.set_cattle_left_on();

create or replace function public.check_animal_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.product <> 'animal' or new.cattle_id is null then return new; end if;
  -- The phone may send the same sale twice (the reply was lost): the copy is ignored later.
  if tg_op = 'INSERT' and exists (select 1 from public.sales where id = new.id) then return new; end if;
  perform 1 from public.cattle where id = new.cattle_id for update;
  if exists (select 1 from public.sales where cattle_id = new.cattle_id and product = 'animal' and id <> new.id) then
    raise exception 'This animal is already sold.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists check_animal_sale on public.sales;
create trigger check_animal_sale before insert or update of cattle_id, product on public.sales
  for each row execute function public.check_animal_sale();

create or replace function public.sale_marks_animal_sold()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.product = 'animal' and old.cattle_id is not null
     and (tg_op = 'DELETE' or new.cattle_id is distinct from old.cattle_id or new.product <> 'animal') then
    -- The sale is gone: the animal is on the farm again.
    update public.cattle set status = 'active'
     where id = old.cattle_id and status = 'sold'
       and not exists (select 1 from public.sales s where s.cattle_id = old.cattle_id and s.product = 'animal');
  end if;
  if tg_op = 'DELETE' then return old; end if;
  if new.product = 'animal' and new.cattle_id is not null then
    update public.cattle set status = 'sold', left_on = new.sale_date
     where id = new.cattle_id and farm_id = new.farm_id and status in ('active', 'sold');
  end if;
  return new;
end;
$$;
drop trigger if exists sale_marks_animal_sold on public.sales;
create trigger sale_marks_animal_sold after insert or delete or update of cattle_id, product, sale_date on public.sales
  for each row execute function public.sale_marks_animal_sold();

create or replace function public.check_milk_animal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.cattle where id = new.cattle_id and left_on < new.record_date) then
    raise exception 'This animal had already left the farm on that day.' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists check_milk_animal on public.milk_records;
create trigger check_milk_animal before insert or update of cattle_id, record_date, quantity_liters on public.milk_records
  for each row execute function public.check_milk_animal();

-- ---------------------------------------------------------------------
-- 6. Dates and numbers that can't be
-- ---------------------------------------------------------------------
-- One day is allowed on top, for farms in other time zones.
create or replace function public.check_not_future()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  c text;
  d date;
begin
  foreach c in array tg_argv loop
    d := (to_jsonb(new) ->> c)::date;
    if d > (now() at time zone 'Asia/Dhaka')::date + 1
       and (tg_op = 'INSERT' or d is distinct from (to_jsonb(old) ->> c)::date) then
      raise exception 'The date is in the future.' using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

do $$
declare
  x text[];
begin
  foreach x slice 1 in array array[
    ['milk_records', 'record_date'], ['flock_daily_logs', 'log_date'], ['cattle_weights', 'weigh_date'],
    ['health_records', 'record_date'], ['breeding_events', 'event_date'], ['flock_health_records', 'record_date'],
    ['sales', 'sale_date'], ['buyer_payments', 'pay_date'], ['transactions', 'txn_date'],
    ['inventory_moves', 'move_date'], ['supplier_payments', 'pay_date'], ['staff_payments', 'paid_on'],
    ['cattle', 'date_of_birth']
  ] loop
    execute format('drop trigger if exists check_not_future on public.%I', x[1]);
    execute format('create trigger check_not_future before insert or update on public.%I for each row execute function public.check_not_future(%L)', x[1], x[2]);
  end loop;
end;
$$;
drop trigger if exists check_not_future on public.cattle;
create trigger check_not_future before insert or update on public.cattle
  for each row execute function public.check_not_future('date_of_birth', 'purchase_date');

create or replace function public.check_flock_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left integer;
  v_was  integer := case when tg_op = 'UPDATE' then old.mortality + old.culled else 0 end;
begin
  if new.eggs_broken > new.eggs_collected
     and (tg_op = 'INSERT' or new.eggs_broken <> old.eggs_broken or new.eggs_collected <> old.eggs_collected) then
    raise exception 'More broken eggs than eggs.' using errcode = '23514';
  end if;
  if new.mortality + new.culled > v_was then
    select current_count into v_left from public.flock_stats where flock_id = new.flock_id;
    if v_left < 0 then
      raise exception 'BIRDS_LEFT:%', greatest(0, v_left + new.mortality + new.culled) using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists check_flock_log on public.flock_daily_logs;
create trigger check_flock_log after insert or update on public.flock_daily_logs
  for each row execute function public.check_flock_log();

-- ---------------------------------------------------------------------
-- 7. Deleting a person
-- ---------------------------------------------------------------------
create or replace function public.admin_delete_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  perform public.admin_assert();
  if p_user = auth.uid() then
    raise exception 'You cannot delete your own account.';
  end if;
  if exists (select 1 from public.farms where owner_id = p_user) then
    raise exception 'This user owns farms. Delete or reassign the farms first.';
  end if;

  select email into v_email from auth.users where id = p_user;
  if v_email is null then raise exception 'User not found.'; end if;

  -- What they recorded on other people's farms stays there, without their name.
  update public.milk_records set created_by = null where created_by = p_user;
  update public.health_records set created_by = null where created_by = p_user;
  update public.breeding_events set created_by = null where created_by = p_user;
  update public.flock_daily_logs set created_by = null where created_by = p_user;
  update public.flock_health_records set created_by = null where created_by = p_user;
  update public.transactions set created_by = null where created_by = p_user;
  update public.cattle_weights set created_by = null where created_by = p_user;
  delete from auth.users where id = p_user;
  perform public.admin_log('user.delete', 'user', p_user::text, jsonb_build_object('email', v_email));
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Contact form
-- ---------------------------------------------------------------------
-- A one-way code of the sender's address, only to count messages from one place.
alter table public.contact_messages add column if not exists sender text;

drop function if exists public.submit_contact_message(text, text, text, text, text);
create or replace function public.submit_contact_message(
  p_name text, p_email text, p_phone text, p_subject text, p_message text, p_sender text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_same integer;
  v_all  integer;
begin
  if coalesce(trim(p_name), '') = '' or char_length(trim(coalesce(p_message, ''))) < 5 then
    raise exception 'Enter your name and a message.' using errcode = '22023';
  end if;
  if coalesce(trim(p_email), '') = '' and coalesce(trim(p_phone), '') = '' then
    raise exception 'Give an email or a phone number so we can reply.' using errcode = '22023';
  end if;
  -- At most 5 messages in 10 minutes from one sender (20 from all unknown ones together), 200 in all.
  select count(*) filter (where sender is not distinct from left(p_sender, 64)), count(*)
    into v_same, v_all
    from public.contact_messages where created_at > now() - interval '10 minutes';
  if v_same >= (case when p_sender is null then 20 else 5 end) or v_all >= 200 then
    raise exception 'Too many messages right now. Please try again later.' using errcode = '22023';
  end if;
  insert into public.contact_messages (name, email, phone, subject, message, user_id, sender)
  values (left(trim(p_name), 120), nullif(lower(trim(p_email)), ''), nullif(left(trim(p_phone), 40), ''),
          nullif(left(trim(p_subject), 160), ''), left(trim(p_message), 4000), auth.uid(), left(p_sender, 64));
end;
$$;
grant execute on function public.submit_contact_message(text, text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- An animal marked sold by hand stops counting from its leaving date.
-- ---------------------------------------------------------------------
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
  -- Money is for owners, managers and workers (not vets); RLS still applies to every read.
  if not public.has_farm_role(p_farm, array['owner', 'manager', 'worker']) then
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
    select sum(quantity) litres, sum(amount) amount
      from public.sales
     where farm_id = p_farm and product = 'milk' and unit = 'litre' and sale_date between p_from and p_to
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

revoke execute on function public.keep_salary_history(), public.set_cattle_left_on(), public.check_animal_sale(),
  public.check_milk_animal(), public.check_not_future(), public.check_flock_log() from public, anon, authenticated;

notify pgrst, 'reload schema';
