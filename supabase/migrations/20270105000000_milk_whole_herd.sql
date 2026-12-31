-- Milk of the whole herd written as one number per milking, for days there is
-- no time to write it cow by cow.
--
-- It is a row of milk_records without an animal. `herd_total` is what the farmer
-- wrote; `quantity_liters` is the part no cow has a row of her own for. So adding
-- up quantity_liters gives the herd's milk everywhere, however it was written,
-- and writing some cows later never counts their milk twice.

alter table public.milk_records alter column cattle_id drop not null;
alter table public.milk_records add column if not exists herd_total numeric(8, 2);
alter table public.milk_records drop constraint if exists milk_records_herd_total;
alter table public.milk_records add constraint milk_records_herd_total
  check ((cattle_id is null) = (herd_total is not null) and (herd_total is null or herd_total >= 0));
create unique index if not exists milk_records_herd_key
  on public.milk_records (farm_id, record_date, session) where cattle_id is null;

-- The herd's row: what is left after the cows with a row of their own.
create or replace function public.milk_herd_rest()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.quantity_liters := greatest(0, new.herd_total - coalesce((
    select sum(m.quantity_liters) from public.milk_records m
     where m.farm_id = new.farm_id and m.record_date = new.record_date and m.session = new.session
       and m.cattle_id is not null), 0));
  return new;
end;
$$;
drop trigger if exists milk_herd_rest on public.milk_records;
create trigger milk_herd_rest before insert or update on public.milk_records
  for each row when (new.cattle_id is null and new.herd_total is not null) execute function public.milk_herd_rest();

-- A cow's own milk changed: the herd's row of that milking is worked out again.
create or replace function public.milk_herd_refresh()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.cattle_id is not null then
    update public.milk_records set herd_total = herd_total
     where farm_id = old.farm_id and record_date = old.record_date and session = old.session and cattle_id is null;
  end if;
  if tg_op <> 'DELETE' and new.cattle_id is not null
     and (tg_op = 'INSERT' or (new.farm_id, new.record_date, new.session) is distinct from (old.farm_id, old.record_date, old.session)) then
    update public.milk_records set herd_total = herd_total
     where farm_id = new.farm_id and record_date = new.record_date and session = new.session and cattle_id is null;
  end if;
  return null;
end;
$$;
drop trigger if exists milk_herd_refresh on public.milk_records;
create trigger milk_herd_refresh after insert or delete or update of farm_id, cattle_id, record_date, session, quantity_liters
  on public.milk_records for each row execute function public.milk_herd_refresh();
revoke execute on function public.milk_herd_rest(), public.milk_herd_refresh() from public, anon, authenticated;

-- The activity log shows what people did, not the herd's row being worked out again.
do $$
begin
  if to_regprocedure('public.log_farm_activity()') is not null then
    drop trigger if exists milk_records_activity_upd on public.milk_records;
    create trigger milk_records_activity_upd after update on public.milk_records
      referencing old table as old_rows new table as new_rows
      for each statement when (pg_trigger_depth() = 0) execute function public.log_farm_activity();
  end if;
end;
$$;

-- Saves a day's morning and evening total together. Null = not written (an
-- earlier total of that milking is taken away). Runs with the caller's own rights.
create or replace function public.save_herd_milk(p_farm uuid, p_day date, p_morning numeric, p_evening numeric)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_session text;
  v_total numeric;
  v_cows numeric;
  v_there boolean;
begin
  foreach v_session in array array['morning', 'evening'] loop
    v_total := case v_session when 'morning' then p_morning else p_evening end;
    select sum(quantity_liters) filter (where cattle_id is not null), coalesce(bool_or(cattle_id is null), false)
      into v_cows, v_there
      from public.milk_records where farm_id = p_farm and record_date = p_day and session = v_session;
    if v_total is null then
      if v_there then
        delete from public.milk_records where farm_id = p_farm and record_date = p_day and session = v_session and cattle_id is null;
        if not found then
          raise exception 'Only the owner or a manager can delete this.' using errcode = '42501';
        end if;
      end if;
      continue;
    end if;
    if v_total < coalesce(v_cows, 0) then
      raise exception 'HERD_LESS:%', round(v_cows, 2) using errcode = '23514';
    end if;
    -- Every litre is already written cow by cow: nothing to add.
    continue when not v_there and v_total = v_cows;
    insert into public.milk_records (farm_id, record_date, session, quantity_liters, herd_total)
    values (p_farm, p_day, v_session, 0, v_total)
    on conflict (farm_id, record_date, session) where cattle_id is null do update set herd_total = excluded.herd_total
      where public.milk_records.herd_total is distinct from excluded.herd_total;
  end loop;
end;
$$;
revoke execute on function public.save_herd_milk(uuid, date, numeric, numeric) from public, anon;
grant execute on function public.save_herd_milk(uuid, date, numeric, numeric) to authenticated;

notify pgrst, 'reload schema';
