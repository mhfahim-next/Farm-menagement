-- Farm activity log: who added, changed or deleted what, and when.
--
-- Filled by triggers only (one row per statement and farm, so saving a milk
-- sheet for 40 cows is one entry "40 milk records added", not 40). Owners and
-- managers can read their farm's log; nobody can write, change or delete it
-- through the API.

create table public.farm_activity (
  id          bigint generated always as identity primary key,
  farm_id     uuid not null references public.farms (id) on delete cascade,
  -- Who did it (auth.uid()); null for the system (reminders, payments, admin scripts).
  -- No foreign key, so deleting an account never touches the log or blocks the delete.
  user_id     uuid,
  entity      text not null,   -- the table, e.g. 'milk_records'
  action      text not null check (action in ('insert', 'update', 'delete')),
  record_id   text,            -- set when the statement touched one row
  row_count   integer not null default 1 check (row_count > 0),
  info        jsonb not null default '{}'::jsonb,  -- a few fields of the (first) row: tag, product, amount…
  changed     jsonb,           -- for a one-row update: the columns that changed
  created_at  timestamptz not null default now()
);

create index farm_activity_farm_idx on public.farm_activity (farm_id, created_at desc, id desc);

alter table public.farm_activity enable row level security;

create policy "farm_activity: managers read" on public.farm_activity
  for select to authenticated
  using (public.has_farm_role(farm_id, array['owner', 'manager']));

revoke insert, update, delete, truncate on public.farm_activity from anon, authenticated;

-- The fields worth showing from a row (values cut to 80 characters).
create or replace function public.activity_info(j jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(
      e.key,
      case when jsonb_typeof(e.value) = 'string' then to_jsonb(left(e.value #>> '{}', 80)) else e.value end
    ),
    '{}'::jsonb
  )
  from jsonb_each(coalesce(j, '{}'::jsonb)) e
  where e.key = any (array[
      'cattle_id', 'flock_id', 'staff_id', 'buyer_id', 'item_id', 'user_id',
      'tag_number', 'name', 'full_name', 'product', 'description', 'category',
      'record_type', 'event_type', 'result', 'type', 'session', 'status', 'role', 'email',
      'quantity_liters', 'quantity', 'amount', 'total', 'weight_kg', 'price',
      'record_date', 'event_date', 'sale_date', 'payment_date', 'log_date', 'date'
    ])
    and jsonb_typeof(e.value) <> 'null'
$$;

create or replace function public.log_farm_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.farm_activity (farm_id, user_id, entity, action, record_id, row_count, info)
    select (j ->> 'farm_id')::uuid, v_uid, tg_table_name, 'insert',
           case when count(*) = 1 then min(j ->> 'id') end,
           count(*),
           public.activity_info((array_agg(j))[1])
      from (select to_jsonb(n) as j from new_rows n) r
     where exists (select 1 from public.farms f where f.id = (r.j ->> 'farm_id')::uuid)
     group by j ->> 'farm_id';

  elsif tg_op = 'DELETE' then
    insert into public.farm_activity (farm_id, user_id, entity, action, record_id, row_count, info)
    select (j ->> 'farm_id')::uuid, v_uid, tg_table_name, 'delete',
           case when count(*) = 1 then min(j ->> 'id') end,
           count(*),
           public.activity_info((array_agg(j))[1])
      from (select to_jsonb(o) as j from old_rows o) r
     -- A farm being deleted takes its records with it: nothing to log then.
     where exists (select 1 from public.farms f where f.id = (r.j ->> 'farm_id')::uuid)
     group by j ->> 'farm_id';

  else -- UPDATE
    insert into public.farm_activity (farm_id, user_id, entity, action, record_id, row_count, info, changed)
    select (nj ->> 'farm_id')::uuid, v_uid, tg_table_name, act,
           case when count(*) = 1 then min(nj ->> 'id') end,
           count(*),
           public.activity_info((array_agg(nj))[1]),
           case when count(*) = 1 then (array_agg(to_jsonb(ch)))[1] end
      from (
        select p.nj, p.ch,
               -- Records hidden with deleted_at count as deleted.
               case when 'deleted_at' = any (p.ch) and p.nj ->> 'deleted_at' is not null then 'delete' else 'update' end as act
          from (
            select a.nj,
                   array(
                     select e.key from jsonb_each(a.nj) e
                      where e.key not in ('updated_at', 'created_at')
                        and e.value is distinct from b.oj -> e.key
                      order by e.key
                   ) as ch
              from (select to_jsonb(n) as nj from new_rows n) a
              join (select to_jsonb(o) as oj from old_rows o) b
                on coalesce(a.nj ->> 'id', a.nj ->> 'user_id') = coalesce(b.oj ->> 'id', b.oj ->> 'user_id')
               and a.nj ->> 'farm_id' = b.oj ->> 'farm_id'
          ) p
         where cardinality(p.ch) > 0
      ) r
     where exists (select 1 from public.farms f where f.id = (r.nj ->> 'farm_id')::uuid)
     group by nj ->> 'farm_id', act;
  end if;
  return null;
end;
$$;

revoke execute on function public.log_farm_activity() from public, anon, authenticated;

-- One trigger per table and kind of change (a trigger with transition tables
-- can only watch one kind).
do $$
declare
  t text;
begin
  foreach t in array array[
    'cattle', 'milk_records', 'health_records', 'breeding_events', 'cattle_weights',
    'transactions', 'sales', 'buyers', 'buyer_payments',
    'inventory_items', 'inventory_moves',
    'flocks', 'flock_daily_logs', 'flock_health_records',
    'staff', 'staff_attendance', 'staff_payments',
    'farm_members', 'farm_invites'
  ] loop
    if exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = t and column_name = 'farm_id'
    ) then
      execute format('drop trigger if exists %I on public.%I', t || '_activity_ins', t);
      execute format('drop trigger if exists %I on public.%I', t || '_activity_upd', t);
      execute format('drop trigger if exists %I on public.%I', t || '_activity_del', t);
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
