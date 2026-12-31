-- Database checks run by CI on a freshly migrated database (psql -v ON_ERROR_STOP=1).
-- Each block raises an exception when a rule is broken. Everything runs in a
-- transaction that is rolled back, so the database is left unchanged.
begin;

-- 1. Every table in public has row-level security.
do $$
declare t text;
begin
  select string_agg(c.relname, ', ') into t
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if t is not null then raise exception 'Tables without RLS: %', t; end if;
end $$;

-- 2. Money and admin functions are not callable by the wrong people.
do $$
declare f text;
begin
  -- only the server (service role) may confirm online payments; nobody may call payment_apply
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('payment_apply', 'payment_online_confirm', 'payment_online_set_ref', 'payment_online_failed', 'push_mark_sent') loop
    if has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute') then
      raise exception '% must not be callable by app users', f;
    end if;
  end loop;
  -- visitors can't call admin functions or create farms / payments
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'admin\_%' or p.proname in ('create_farm', 'payment_create', 'payment_cancel')) loop
    if has_function_privilege('anon', f, 'execute') then
      raise exception '% must not be callable by visitors', f;
    end if;
  end loop;
end $$;

-- 3. Business rules, as a signed-in farmer.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        'ci-farmer@example.com', '{"full_name": "CI Farmer"}', now(), now());

\o /dev/null
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
\o
set local role authenticated;

do $$
declare
  v_farm uuid;
  v_cow uuid;
  v_doe uuid;
  v_batch uuid;
  v_ok boolean;
begin
  v_farm := public.create_farm('CI farm', null, 'BDT', true, false, true, true, true);

  -- the animal type sets species and sex
  insert into public.cattle (farm_id, tag_number, category) values (v_farm, 'C-1', 'cow') returning id into v_cow;
  insert into public.cattle (farm_id, tag_number, category) values (v_farm, 'G-1', 'doe') returning id into v_doe;
  if (select species || ':' || sex from public.cattle where id = v_doe) <> 'goat:female' then
    raise exception 'doe should be a female goat';
  end if;

  -- a goat kid can't have a cow as its mother
  v_ok := false;
  begin
    insert into public.cattle (farm_id, tag_number, category, mother_id) values (v_farm, 'G-2', 'doeling', v_cow);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'goat kid with a cow mother was accepted'; end if;

  -- broiler batch: can't sell more birds than are alive
  insert into public.flocks (farm_id, name, kind, initial_count, placed_date) values (v_farm, 'Batch 1', 'broiler', 100, current_date - 30)
    returning id into v_batch;
  insert into public.flock_daily_logs (farm_id, flock_id, log_date, mortality) values (v_farm, v_batch, current_date - 1, 10);
  v_ok := false;
  begin
    insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount, flock_id, head_count)
    values (v_farm, current_date, 'birds', 'broiler', 200, 'kg', 160, 32000, 32000, v_batch, 91);
  exception when others then v_ok := sqlerrm like 'BIRDS_LEFT:90%';
  end;
  if not v_ok then raise exception 'selling 91 of 90 live birds was accepted'; end if;
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount, flock_id, head_count)
  values (v_farm, current_date, 'birds', 'broiler', 180, 'kg', 160, 28800, 28800, v_batch, 90);
  if (select current_count from public.flock_stats where flock_id = v_batch) <> 0 then
    raise exception 'live birds should be 0 after selling all';
  end if;

  -- broiler logs don't count as layer eggs/feed in cost per egg
  if (select layer_feed_kg + eggs_collected from public.farm_monthly_summary(v_farm, current_date - 40, current_date) order by month desc limit 1) <> 0 then
    raise exception 'broiler logs leaked into layer numbers';
  end if;

  -- a farmer can't mark a payment paid or approve one
  v_ok := false;
  begin
    perform public.admin_review_payment(gen_random_uuid(), true, null);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could approve a payment'; end if;

  -- reminders: own choices only, no "done" marks on other farms, no send log, no admin stats
  insert into public.notification_prefs (user_id, email, muted) values (auth.uid(), 'daily', '{stock}');
  v_ok := false;
  begin
    insert into public.notification_prefs (user_id) values ('00000000-0000-4000-8000-0000000000c2');
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could write someone else''s reminder settings'; end if;
  insert into public.reminder_dismissals (user_id, farm_id, key) values (auth.uid(), v_farm, 'vaccine:x:2026-10-26');
  v_ok := false;
  begin
    insert into public.reminder_dismissals (user_id, farm_id, key) values (auth.uid(), gen_random_uuid(), 'vaccine:x:2026-10-26');
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could mark reminders on a farm they are not in'; end if;
  perform public.push_subscribe('https://push.example.com/abc', repeat('p', 87), repeat('a', 22), 'CI');
  if (select count(*) from public.push_subscriptions where user_id = auth.uid()) <> 1 then
    raise exception 'push subscription was not saved';
  end if;
  v_ok := false;
  begin
    perform 1 from public.reminder_sends;
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could read the reminder send log'; end if;
  v_ok := false;
  begin
    perform public.admin_reminder_stats();
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could read reminder stats'; end if;

  -- tool settings: everyone reads them, only super admins change them
  perform 1 from public.tool_settings;
  v_ok := false;
  begin
    perform public.admin_save_tool_params('weight', '{"divisor": 9000}'::jsonb);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could change the tool settings'; end if;
  v_ok := false;
  begin
    insert into public.tool_settings (tool, params) values ('weight', '{"divisor": 9000}'::jsonb);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could write tool_settings directly'; end if;
  v_ok := false;
  begin
    perform public.admin_reset_tool_params();
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'a farmer could reset the tool settings'; end if;

  -- farm settings: the owner can change every kind and the profit-per-animal switch
  update public.farms set has_goat = false, has_broiler = false, show_animal_profit = false where id = v_farm;
  if (select has_goat or has_broiler or show_animal_profit from public.farms where id = v_farm) then
    raise exception 'farm settings were not saved';
  end if;
  -- profit per animal: works on your farm, refused on someone else's
  if jsonb_typeof(public.animal_profit_data(v_farm, current_date - 30, current_date)->'animals') <> 'array' then
    raise exception 'animal_profit_data returned no animals list';
  end if;
  v_ok := false;
  begin
    perform public.animal_profit_data(gen_random_uuid(), current_date - 30, current_date);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'animal profit of another farm was readable'; end if;

  -- animal photos: only into your own farm's folder
  if not public.can_write_animal_photo(v_farm::text || '/cow.jpg') then raise exception 'staff could not add an animal photo'; end if;
  if public.can_write_animal_photo(gen_random_uuid()::text || '/cow.jpg') then raise exception 'a photo could go into another farm'; end if;
  if public.can_write_animal_photo('../cow.jpg') then raise exception 'a photo path outside a farm was accepted'; end if;
end $$;

-- 3b. Fixes of December 2026, still as the same farmer (Business, so a second flock fits).
reset role;
update public.farms set plan = 'business' where name = 'CI farm';
set local role authenticated;
do $$
declare
  v_farm uuid := (select id from public.farms where name = 'CI farm');
  v_cow uuid := (select id from public.cattle where tag_number = 'C-1');
  v_flock uuid;
  v_staff uuid;
  v_sale uuid;
  v_ok boolean;
  v_max integer;
  v_id uuid;
begin
  -- an animal is sold once; deleting the sale brings it back
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, amount, paid_amount, cattle_id)
  values (v_farm, current_date - 2, 'animal', 'dairy', 1, 'piece', 90000, 90000, v_cow) returning id into v_sale;
  if (select status || left_on from public.cattle where id = v_cow) <> 'sold' || (current_date - 2) then
    raise exception 'selling should mark the animal sold on the day of the sale';
  end if;
  v_ok := false;
  begin
    insert into public.sales (farm_id, sale_date, product, module, quantity, unit, amount, paid_amount, cattle_id)
    values (v_farm, current_date, 'animal', 'dairy', 1, 'piece', 90000, 90000, v_cow);
  exception when others then v_ok := sqlerrm like 'This animal is already sold%';
  end;
  if not v_ok then raise exception 'the same animal was sold twice'; end if;
  insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values (v_farm, v_cow, current_date - 3, 'morning', 5);
  v_ok := false;
  begin
    insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values (v_farm, v_cow, current_date, 'morning', 5);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'milk was accepted after the animal was sold'; end if;
  delete from public.sales where id = v_sale;
  if (select status from public.cattle where id = v_cow and left_on is null) is distinct from 'active' then
    raise exception 'deleting the sale should bring the animal back';
  end if;
  update public.cattle set status = 'sold' where id = v_cow;
  if (select x ->> 'left' from jsonb_array_elements(public.animal_profit_data(v_farm, current_date - 30, current_date) -> 'animals') x where x ->> 'tag_number' = 'C-1') is null then
    raise exception 'an animal marked sold by hand has no leaving date';
  end if;
  update public.cattle set status = 'active' where id = v_cow;

  -- no dates in the future
  v_ok := false;
  begin
    insert into public.transactions (farm_id, txn_date, txn_type, category, amount) values (v_farm, current_date + 30, 'expense', 'Feed', 5);
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'an expense in the future was accepted'; end if;

  -- no more deaths than birds, no more broken eggs than eggs
  insert into public.flocks (farm_id, name, kind, initial_count, placed_date) values (v_farm, 'Layer 1', 'layer', 100, current_date - 30) returning id into v_flock;
  insert into public.flock_daily_logs (farm_id, flock_id, log_date, mortality, eggs_collected, eggs_broken) values (v_farm, v_flock, current_date - 1, 40, 50, 2);
  v_ok := false;
  begin
    insert into public.flock_daily_logs (farm_id, flock_id, log_date, mortality) values (v_farm, v_flock, current_date, 61);
  exception when others then v_ok := sqlerrm like 'BIRDS_LEFT:60%';
  end;
  if not v_ok then raise exception '61 deaths of 60 birds were accepted'; end if;
  insert into public.flock_daily_logs (farm_id, flock_id, log_date, mortality) values (v_farm, v_flock, current_date, 60);
  v_ok := false;
  begin
    update public.flock_daily_logs set eggs_broken = 51 where flock_id = v_flock and log_date = current_date - 1;
  exception when others then v_ok := true;
  end;
  if not v_ok then raise exception 'more broken eggs than eggs were accepted'; end if;

  -- a raise keeps the old salary for the months before it
  insert into public.staff (farm_id, name, monthly_salary) values (v_farm, 'Worker', 10000) returning id into v_staff;
  update public.staff set monthly_salary = 12000 where id = v_staff;
  update public.staff set monthly_salary = 13000 where id = v_staff;
  if (select salary_history from public.staff where id = v_staff)
     <> jsonb_build_array(jsonb_build_object('until', to_char(now() at time zone 'Asia/Dhaka', 'YYYY-MM'), 'amount', 10000)) then
    raise exception 'the old salary was not kept';
  end if;
  update public.staff set monthly_salary = 14000, salary_history = null where id = v_staff;
  if (select salary_history from public.staff where id = v_staff) <> '[]'::jsonb then raise exception 'a corrected salary should count for every month'; end if;

  -- an answered AI prompt can't be given back
  select (public.ai_prompts_status(v_farm) ->> 'max')::integer into v_max;
  if coalesce(v_max, 1) > 0 then
    v_id := public.ai_use_prompt(v_farm);
    perform public.ai_record_usage(v_id, 'm', 10, 10);
    perform public.ai_cancel_prompt(v_id);
    if (public.ai_prompts_status(v_farm) ->> 'used')::integer <> 1 then raise exception 'an answered AI prompt was given back'; end if;
  end if;
end $$;

reset role;

-- 3c. Plans: a further farm gets the same end date; another plan part-way keeps the days left.
update public.farms set plan = 'business', plan_expires_at = now() + interval '20 days' where name = 'CI farm';
set local role authenticated;
do $$
begin
  perform public.create_farm('CI second farm', null, 'BDT', true, false, false, false, false);
end $$;
reset role;
do $$
declare
  a public.farms;
  b public.farms;
  v_pay uuid;
begin
  select * into a from public.farms where name = 'CI farm';
  select * into b from public.farms where name = 'CI second farm';
  if b.plan <> 'business' or b.plan_expires_at is distinct from a.plan_expires_at then
    raise exception 'a further farm should have the same plan until the same day (% until %)', b.plan, b.plan_expires_at;
  end if;
  insert into public.payments (farm_id, plan, months, currency, amount, method, status, period_start, period_end)
  values (a.id, 'business', 1, 'BDT', 1000, (select key from public.payment_methods limit 1), 'paid', now() - interval '10 days', a.plan_expires_at);
  insert into public.payments (farm_id, plan, months, currency, amount, method, status)
  values (a.id, 'pro', 1, 'BDT', 500, (select key from public.payment_methods limit 1), 'pending') returning id into v_pay;
  perform public.payment_apply(v_pay);
  select * into a from public.farms where name = 'CI farm';
  -- 20 days at 1000 a month are worth 40 days at 500 a month
  if a.plan <> 'pro' or abs(extract(epoch from a.plan_expires_at - (now() + interval '1 month' + interval '40 days'))) > 5 then
    raise exception 'the days left were lost: % until %', a.plan, a.plan_expires_at;
  end if;
  if (select plan from public.farms where name = 'CI second farm') <> 'pro' then raise exception 'the second farm should follow'; end if;
end $$;

-- 4. Deleting your own account (Google Play rule) waits 30 days: refused while others
--    share a farm you own; a request deletes nothing; signing in again cancels it; only
--    the server (service role) deletes, and then only the reason and dates stay.
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-owner@example.com', '{}', now(), now()),
  ('00000000-0000-4000-8000-0000000000c3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-worker@example.com', '{}', now(), now());
\o /dev/null
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c2","role":"authenticated"}', true);
\o
set local role authenticated;
do $$
declare v_farm uuid;
begin
  v_farm := public.create_farm('CI shared farm', null, 'BDT', true, false, false, false, false);
  perform set_config('ci.farm', v_farm::text, true);
end $$;
reset role;
update public.farms set plan = 'business' where id = current_setting('ci.farm')::uuid;
insert into public.farm_members (farm_id, user_id, role) values (current_setting('ci.farm')::uuid, '00000000-0000-4000-8000-0000000000c3', 'worker');
set local role authenticated;
do $$
declare v_ok boolean := false;
begin
  begin
    perform public.request_account_deletion('too_expensive', 'note', 'app');
  exception when others then v_ok := sqlerrm like 'SHARED_FARM:%';
  end;
  if not v_ok then raise exception 'an owner could delete their account while others share the farm'; end if;
end $$;
reset role;
delete from public.farm_members where user_id = '00000000-0000-4000-8000-0000000000c3';
set local role authenticated;
do $$
declare v_due timestamptz; v_ok boolean := false;
begin
  v_due := public.request_account_deletion('too_expensive', 'Costs too much', 'app');
  if v_due < now() + interval '29 days' then raise exception 'the deletion does not wait 30 days'; end if;
  -- Only the service role deletes; a person can't delete at once or read the requests.
  begin
    perform public.delete_account_now((select id from public.account_deletion_requests limit 1), 'admin');
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'a person could delete an account at once'; end if;
  if exists (select 1 from public.account_deletion_requests) then raise exception 'a non-admin can read deletion requests'; end if;
end $$;
reset role;
do $$
declare r public.account_deletion_requests;
begin
  select * into r from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-0000000000c2';
  if r.status <> 'pending' or r.email <> 'ci-owner@example.com' or r.reason <> 'too_expensive' or jsonb_array_length(r.farms) <> 1 then raise exception 'request not saved as asked'; end if;
  if not exists (select 1 from public.farms where id = current_setting('ci.farm')::uuid) then raise exception 'the request deleted the farm at once'; end if;
end $$;
-- Signing in again cancels it.
update auth.users set last_sign_in_at = now() + interval '1 second' where id = '00000000-0000-4000-8000-0000000000c2';
do $$
begin
  if not exists (select 1 from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-0000000000c2' and status = 'cancelled' and cancelled_by = 'login') then
    raise exception 'signing in again did not cancel the deletion';
  end if;
end $$;
-- Asked again, then deleted by the server: the account and the farm go, only the reason stays.
set local role authenticated;
select public.request_account_deletion('other_app', null, 'web') is not null as asked;
reset role;
do $$
declare v_id uuid; r public.account_deletion_requests;
begin
  select id into v_id from public.account_deletion_requests where user_id = '00000000-0000-4000-8000-0000000000c2' and status = 'pending';
  if public.delete_account_now(v_id, 'schedule') <> 'deleted' then raise exception 'the server could not delete'; end if;
  if exists (select 1 from auth.users where id = '00000000-0000-4000-8000-0000000000c2') then raise exception 'the account was not deleted'; end if;
  if exists (select 1 from public.farms where id = current_setting('ci.farm')::uuid) then raise exception 'the farm owned alone was not deleted'; end if;
  select * into r from public.account_deletion_requests where id = v_id;
  if r.status <> 'deleted' or r.email is not null or r.full_name is not null or r.phone is not null or r.user_id is not null or r.reason <> 'other_app' then
    raise exception 'personal details stayed after deletion';
  end if;
  if has_function_privilege('anon', 'public.request_account_deletion(text, text, text)', 'execute') then raise exception 'visitors can ask to delete accounts'; end if;
  if has_function_privilege('authenticated', 'public.delete_account_now(uuid, text)', 'execute') then raise exception 'people can call delete_account_now'; end if;
  if exists (select 1 from pg_proc where proname = 'delete_my_account') then raise exception 'the instant delete is still there'; end if;
end $$;
-- 5. Find a vet: only verified, listed doctors; phone only when they chose to show it;
--    never their email; inviting one needs owner/manager and creates a normal vet invite.
reset role;
insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-vet1@example.com', '{"account_type":"doctor","doctor_reg_no":"BVC-1"}', now(), now()),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-vet2@example.com', '{"account_type":"doctor","doctor_reg_no":"BVC-2"}', now(), now()),
  ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ci-vet3@example.com', '{"account_type":"doctor","doctor_reg_no":"BVC-3"}', now(), now());
update public.profiles set full_name = 'Dr One', phone = '01711111111', doctor_verified = true, doctor_district = 'gazipur', doctor_area = 'Sreepur', doctor_show_phone = true where id = '00000000-0000-4000-8000-0000000000d1';
update public.profiles set full_name = 'Dr Two', phone = '01722222222', doctor_verified = true, doctor_district = 'dhaka' where id = '00000000-0000-4000-8000-0000000000d2';
update public.profiles set full_name = 'Dr Three', doctor_verified = false, doctor_district = 'gazipur' where id = '00000000-0000-4000-8000-0000000000d3';
\o /dev/null
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated","email":"ci-farmer@example.com"}', true);
\o
set local role authenticated;
do $$
declare v_farm uuid; v_names text; v_phone2 text; v_res text;
begin
  select string_agg(full_name, ',' order by full_name) into v_names from public.find_doctors('gazipur', null, false, 100) where full_name like 'Dr %' and full_name not like 'Dr. %';
  if v_names <> 'Dr One,Dr Two' then raise exception 'doctor list wrong: %', v_names; end if;
  if exists (select 1 from (select full_name, row_number() over () n from public.find_doctors('gazipur', null, false, 100)) x where x.full_name = 'Dr Two' and x.n < (select n from (select full_name, row_number() over () n from public.find_doctors('gazipur', null, false, 100)) y where y.full_name = 'Dr One')) then raise exception 'own district not first'; end if;
  if exists (select 1 from public.find_doctors('gazipur', null, true, 100) where district <> 'gazipur') or not exists (select 1 from public.find_doctors('gazipur', null, true, 100) where full_name = 'Dr One') then raise exception 'only-district filter wrong'; end if;
  select phone into v_phone2 from public.find_doctors(null, 'Dr Two', false, 50);
  if v_phone2 is not null then raise exception 'a hidden phone number was shown'; end if;
  if (select phone from public.find_doctors(null, 'Sreepur', false, 100) where full_name = 'Dr One') is distinct from '01711111111' then raise exception 'search by area / shown phone failed'; end if;
  select id into v_farm from public.farms where name = 'CI farm';
  v_res := public.invite_listed_doctor(v_farm, '00000000-0000-4000-8000-0000000000d1');
  if v_res <> 'invited' then raise exception 'invite result %', v_res; end if;
  if public.invite_listed_doctor(v_farm, '00000000-0000-4000-8000-0000000000d1') <> 'pending' then raise exception 'second invite not reported as pending'; end if;
  if not exists (select 1 from public.farm_invites where farm_id = v_farm and email = 'ci-vet1@example.com' and role = 'vet' and status = 'pending') then raise exception 'no vet invite made'; end if;
  begin
    perform public.invite_listed_doctor(v_farm, '00000000-0000-4000-8000-0000000000d3');
    raise exception 'an unverified doctor could be invited';
  exception when others then if sqlerrm not like 'DOCTOR_NOT_FOUND%' then raise; end if;
  end;
end $$;
reset role;
do $$
begin
  if has_function_privilege('anon', 'public.find_doctors(text, text, boolean, integer)', 'execute') then raise exception 'visitors can list doctors'; end if;
  if has_function_privilege('anon', 'public.invite_listed_doctor(uuid, uuid)', 'execute') then raise exception 'visitors can invite doctors'; end if;
end $$;
-- Money in hand: only what was paid counts, from the starting day on.
set local role authenticated;
do $$
declare v_farm uuid := (select id from public.farms where name = 'CI farm'); v_buyer uuid; v_day date := current_date - 200; v_id uuid;
begin
  if public.cash_balance(v_farm, v_day) is not null then raise exception 'a balance before it was set up'; end if;
  insert into public.cash_openings (farm_id, start_date, amount) values (v_farm, v_day, 12000);
  insert into public.buyers (farm_id, name) values (v_farm, 'Karim') returning id into v_buyer;
  insert into public.transactions (farm_id, txn_date, txn_type, module, category, amount) values
    (v_farm, v_day - 1, 'income', 'dairy', 'Other income', 999), (v_farm, v_day, 'expense', 'dairy', 'Feed', 2400);
  insert into public.sales (farm_id, buyer_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount)
    values (v_farm, v_buyer, v_day, 'milk', 'dairy', 40, 'litre', 75, 3000, 2000);
  insert into public.buyer_payments (farm_id, buyer_id, pay_date, amount) values (v_farm, v_buyer, v_day + 1, 1000);
  insert into public.cash_entries (farm_id, entry_date, kind, amount) values (v_farm, v_day, 'take', 2000), (v_farm, v_day + 1, 'count', -50);
  if public.cash_balance(v_farm, v_day) <> 12000 then raise exception 'opening wrong'; end if;
  if public.cash_balance(v_farm, v_day + 1) <> 9600 then raise exception 'closing wrong: %', public.cash_balance(v_farm, v_day + 1); end if;
  if public.cash_balance(v_farm, v_day + 2) <> 10550 then raise exception 'next closing wrong: %', public.cash_balance(v_farm, v_day + 2); end if;
  -- cash and bank apart: a sale paid by bKash, and cash put in the bank
  update public.cash_openings set bank_amount = 500 where farm_id = v_farm;
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount, account)
    values (v_farm, v_day + 2, 'manure', 'dairy', 10, 'kg', 30, 300, 300, 'bank');
  insert into public.cash_entries (farm_id, entry_date, kind, amount) values (v_farm, v_day + 2, 'deposit', 1000);
  if (select array_agg(round(x)) from public.cash_sheet(v_farm, v_day - 3, v_day + 3) s,
        lateral unnest(array[s.cash_open, s.cash_in, s.cash_out, s.cash_close, s.receivable, s.bank_open, s.bank_in, s.bank_out, s.bank_close]) x)
     <> array[12000, 2000, 4400, 9600, 1000, 500, 0, 0, 500,   9600, 1000, 50, 10550, 0, 500, 0, 0, 500,
              10550, 0, 1000, 9550, 0, 500, 1300, 0, 1800,   9550, 0, 0, 9550, 0, 1800, 0, 0, 1800]::numeric[] then
    raise exception 'cash sheet wrong: %', (select json_agg(s) from public.cash_sheet(v_farm, v_day - 3, v_day + 3) s);
  end if;
  if public.account_balance(v_farm, v_day + 3, 'cash') + public.account_balance(v_farm, v_day + 3, 'bank') <> public.cash_balance(v_farm, v_day + 3) + 500 then
    raise exception 'cash and bank do not add up';
  end if;
  begin
    insert into public.cash_entries (farm_id, kind, amount) values (v_farm, 'take', -5);
    raise exception 'a negative withdrawal was accepted';
  exception when check_violation then null;
  end;
end $$;
reset role;
-- Milk in stock: a farm that started it can't sell more than it has.
set local role authenticated;
do $$
declare v_farm uuid := (select id from public.farms where name = 'CI farm'); a uuid; b uuid; d date := current_date - 100; v_sale uuid; v_msg text;
begin
  insert into public.cattle (farm_id, tag_number, category) values (v_farm, 'MS-1', 'cow') returning id into a;
  insert into public.cattle (farm_id, tag_number, category) values (v_farm, 'MS-2', 'cow') returning id into b;
  -- not started: nothing is refused
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, d - 10, 'milk', 'dairy', 50, 'litre', 10, 500, 500);
  insert into public.milk_stock_openings (farm_id, start_date, litres) values (v_farm, d, 0);
  insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values
    (v_farm, a, d, 'morning', 70), (v_farm, b, d, 'morning', 70), (v_farm, a, d + 1, 'morning', 70), (v_farm, b, d + 1, 'morning', 70);
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, d, 'milk', 'dairy', 120, 'litre', 10, 1200, 1200);
  begin
    insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, d + 1, 'milk', 'dairy', 161, 'litre', 10, 1610, 1610);
    raise exception 'sold more milk than there is';
  exception when check_violation then get stacked diagnostics v_msg = message_text; end;
  if v_msg <> 'MILK_LEFT:160.00' then raise exception 'wrong message %', v_msg; end if;
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, d + 1, 'milk', 'dairy', 160, 'litre', 10, 1600, 1600) returning id into v_sale;
  -- yesterday's 20 litres are sold now, so they can't be used on that day either
  begin
    insert into public.milk_stock_entries (farm_id, entry_date, kind, litres) values (v_farm, d, 'home', 1);
    raise exception 'used milk that was sold later';
  exception when check_violation then null; end;
  -- less milk recorded than was sold
  begin
    insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values (v_farm, a, d, 'morning', 60), (v_farm, b, d, 'morning', 75)
      on conflict (cattle_id, record_date, session) do update set quantity_liters = excluded.quantity_liters;
    raise exception 'milk that was sold was taken off the record';
  exception when check_violation then get stacked diagnostics v_msg = message_text; end;
  if v_msg <> 'MILK_USED:5.00' then raise exception 'wrong message %', v_msg; end if;
  -- the same total split differently is fine, and so is a change of payment
  insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values (v_farm, a, d, 'morning', 60), (v_farm, b, d, 'morning', 80)
    on conflict (cattle_id, record_date, session) do update set quantity_liters = excluded.quantity_liters;
  update public.sales set notes = 'x' where id = v_sale;
  update public.sales set quantity = 150, amount = 1500, paid_amount = 1500 where id = v_sale;
  insert into public.milk_stock_entries (farm_id, entry_date, kind, litres) values (v_farm, d + 1, 'calf', 4), (v_farm, d + 1, 'count', -1);
  -- 5 litres left = 5.15 kg
  begin
    insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, d + 2, 'milk', 'dairy', 5.3, 'kg', 10, 53, 53);
    raise exception 'sold too many kg';
  exception when check_violation then null; end;
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, d + 2, 'milk', 'dairy', 5.15, 'kg', 10, 51.5, 51.5);
  begin
    update public.milk_stock_openings set start_date = d + 1 where farm_id = v_farm;
    raise exception 'started again with less milk than was sold';
  exception when check_violation then get stacked diagnostics v_msg = message_text; end;
  if v_msg <> 'MILK_SHORT:20.00' then raise exception 'wrong message %', v_msg; end if;
end $$;
reset role;
-- deleting a whole farm is never held back by its milk
do $$
begin
  begin
    delete from public.farms where name = 'CI farm';
    raise exception using errcode = 'P0002', message = 'undo';
  exception when no_data_found then null;
  end;
end $$;

\o /dev/null
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
\o
set local role authenticated;
do $$
begin
  if exists (select 1 from public.cash_ledger) or exists (select 1 from public.cash_openings) then raise exception 'someone else can see a farm''s cash'; end if;
end $$;
reset role;

-- A doctor (no farm of their own) can't browse other doctors, and a worker can't invite.
\o /dev/null
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
\o
set local role authenticated;
do $$
declare v_ok boolean := false;
begin
  begin
    perform public.find_doctors(null, null, false, 50);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'a doctor could browse the doctor list'; end if;
  v_ok := false;
  begin
    perform public.invite_listed_doctor((select id from public.farms limit 1), '00000000-0000-4000-8000-0000000000d1');
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'a non-member could invite to a farm'; end if;
end $$;
reset role;

-- A milk sale can say morning or evening; nothing else can.
do $$
declare v_ok boolean := false; v_farm uuid := (select id from public.farms limit 1);
begin
  if not exists (select 1 from pg_constraint where conname = 'sales_session_check') then raise exception 'sales.session is unchecked'; end if;
  begin
    insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount, session)
    values (v_farm, current_date, 'manure', 'general', 1, 'kg', 1, 1, 1, 'morning');
  exception when check_violation then v_ok := true;
  end;
  if not v_ok then raise exception 'a sale of something else took a milking session'; end if;
end $$;

-- Everyone arranges only their own overview, and only on a farm they belong to.
do $$
declare v_farm uuid; v_user uuid; v_seen integer; v_ok boolean := false;
begin
  select farm_id, user_id into v_farm, v_user from public.farm_members limit 1;
  insert into public.dashboard_layouts (farm_id, user_id, widgets) values (v_farm, v_user, array['quick', 'milk30']);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_seen from public.dashboard_layouts;
  if v_seen <> 1 then raise exception 'a member cannot read their own overview'; end if;
  update public.dashboard_layouts set widgets = array['milk7'] where farm_id = v_farm;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d2","role":"authenticated"}', true);
  select count(*) into v_seen from public.dashboard_layouts;
  if v_seen <> 0 then raise exception 'someone else can read an overview'; end if;
  begin
    insert into public.dashboard_layouts (farm_id, widgets) values (v_farm, array['quick']);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'a stranger could keep an overview on a farm'; end if;
  reset role;
  if (select widgets from public.dashboard_layouts where farm_id = v_farm and user_id = v_user) <> array['milk7'] then raise exception 'the overview was not saved'; end if;
end $$;

-- Milk sold by the kilogram counts in the month's milk, and view-only members can see each animal's profit.
do $$
declare v_farm uuid := (select id from public.farms where has_dairy limit 1); v_before numeric; v_after numeric; v_user uuid;
begin
  select milk_sold_litres into v_before from public.farm_monthly_summary(v_farm, current_date, current_date);
  alter table public.sales disable trigger user;
  insert into public.sales (farm_id, sale_date, product, module, quantity, unit, unit_price, amount, paid_amount) values (v_farm, current_date, 'milk', 'dairy', 103, 'kg', 1, 103, 103);
  alter table public.sales enable trigger user;
  select milk_sold_litres into v_after from public.farm_monthly_summary(v_farm, current_date, current_date);
  if v_after - v_before <> 100 then raise exception 'milk sold by the kg is not counted: %', v_after - v_before; end if;
  select user_id into v_user from public.farm_members where farm_id = v_farm limit 1;
  update public.farm_members set role = 'viewer' where farm_id = v_farm and user_id = v_user;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  perform public.animal_profit_data(v_farm, current_date - 30, current_date);
end $$;

-- The whole herd's milk as one number: cows written later are part of it, never added on top.
do $$
declare
  v_farm uuid := (select id from public.farms where has_dairy limit 1);
  v_user uuid; v_cow uuid; v_cow2 uuid; v_day date := current_date - 200; v_sum numeric; v_rest numeric; v_log int; v_ok boolean := false;
begin
  select user_id into v_user from public.farm_members where farm_id = v_farm limit 1;
  update public.farm_members set role = 'worker' where farm_id = v_farm and user_id = v_user;
  insert into public.cattle (farm_id, tag_number, category, sex) values (v_farm, 'HM-1', 'cow', 'female') returning id into v_cow;
  insert into public.cattle (farm_id, tag_number, category, sex) values (v_farm, 'HM-2', 'cow', 'female') returning id into v_cow2;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.save_herd_milk(v_farm, v_day, 34, null);
  perform public.save_herd_milk(v_farm, v_day, 34, 27.5);
  select sum(quantity_liters) into v_sum from public.milk_records where farm_id = v_farm and record_date = v_day;
  if v_sum <> 61.5 then raise exception 'herd milk: % instead of 61.5', v_sum; end if;
  reset role; select count(*) into v_log from public.farm_activity where farm_id = v_farm and entity = 'milk_records'; set local role authenticated;

  -- two cows on their own, in one go, then one corrected
  insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values (v_farm, v_cow, v_day, 'morning', 8), (v_farm, v_cow2, v_day, 'morning', 6);
  update public.milk_records set quantity_liters = 9 where cattle_id = v_cow and record_date = v_day;
  select sum(quantity_liters), max(quantity_liters) filter (where cattle_id is null) into v_sum, v_rest from public.milk_records where farm_id = v_farm and record_date = v_day and session = 'morning';
  if v_sum <> 34 or v_rest <> 19 then raise exception 'cows were counted twice: sum %, rest %', v_sum, v_rest; end if;
  reset role;
  if (select count(*) from public.farm_activity where farm_id = v_farm and entity = 'milk_records') <> v_log + 2 then raise exception 'the activity log shows changes nobody made'; end if;
  set local role authenticated;

  -- less than the cows already gave is refused
  begin
    perform public.save_herd_milk(v_farm, v_day, 10, 27.5);
  exception when check_violation then v_ok := sqlerrm = 'HERD_LESS:15.00';
  end;
  if not v_ok then raise exception 'a total below the cows'' milk was accepted'; end if;
  -- more than the total from the cows: the cows count
  update public.milk_records set quantity_liters = 40 where cattle_id = v_cow and record_date = v_day;
  select sum(quantity_liters) into v_sum from public.milk_records where farm_id = v_farm and record_date = v_day and session = 'morning';
  if v_sum <> 46 then raise exception 'cows above the total: %', v_sum; end if;
  -- a worker can't take a total away
  v_ok := false;
  begin
    perform public.save_herd_milk(v_farm, v_day, 46, null);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'a worker could delete the herd''s milk'; end if;
  reset role;

  -- a cow deleted for good: the total stays what was written
  delete from public.cattle where id = v_cow;
  select sum(quantity_liters) into v_sum from public.milk_records where farm_id = v_farm and record_date = v_day and session = 'morning';
  if v_sum <> 34 then raise exception 'the total changed with a deleted cow: %', v_sum; end if;
  -- written cow by cow only: the same total adds nothing
  insert into public.milk_records (farm_id, cattle_id, record_date, session, quantity_liters) values (v_farm, v_cow2, v_day - 1, 'morning', 7);
  perform public.save_herd_milk(v_farm, v_day - 1, 7, null);
  if exists (select 1 from public.milk_records where farm_id = v_farm and record_date = v_day - 1 and cattle_id is null) then raise exception 'an empty herd row was made'; end if;
  -- strangers and viewers
  update public.farm_members set role = 'viewer' where farm_id = v_farm and user_id = v_user;
  set local role authenticated; v_ok := false;
  begin
    perform public.save_herd_milk(v_farm, v_day - 2, 5, null);
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'a view-only member could write the herd''s milk'; end if;
  reset role;
  perform public.animal_profit_data(v_farm, v_day, current_date);
end $$;
-- Supabase usage: sizes only for a super admin, one line per day
do $$
declare v_user uuid := gen_random_uuid(); v_u jsonb; v_ok boolean := false;
begin
  insert into auth.users (id, email) values (v_user, 'usage@checks.test');
  insert into storage.objects (bucket_id, name, metadata) values ('receipts', 'usage/a.webp', '{"size": 1500}'), ('receipts', 'usage/b.webp', null);
  insert into public.supabase_size_days values ((now() at time zone 'Asia/Dhaka')::date - 40, 1, 1), ((now() at time zone 'Asia/Dhaka')::date - 20, 2, 3);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.admin_supabase_usage();
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'anyone could read the Supabase usage'; end if;
  v_ok := false;
  begin
    perform 1 from public.supabase_usage_settings;
  exception when insufficient_privilege then v_ok := true;
  end;
  if not v_ok then raise exception 'the usage settings are open'; end if;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  update public.profiles set is_super_admin = true where id = v_user;
  perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.admin_set_supabase_usage('pro', 14, ' my-org ');
  perform public.admin_supabase_usage();
  v_u := public.admin_supabase_usage();
  if v_u -> 'settings' <> '{"plan": "pro", "cycle_day": 14, "org_slug": "my-org"}' then raise exception 'usage settings: %', v_u -> 'settings'; end if;
  if (v_u #>> '{before,db}')::int <> 2 or (v_u #>> '{now,files}')::int < 1500 or (v_u #>> '{now,db}')::bigint <= 0 then raise exception 'usage sizes: %', v_u; end if;
  if jsonb_array_length(v_u -> 'tables') <> 8 or not exists (select 1 from jsonb_array_elements(v_u -> 'folders') f where f ->> 'name' = 'receipts' and (f ->> 'files')::int >= 2) then raise exception 'usage lists: %', v_u; end if;
  reset role;
end $$;
rollback;
\echo 'database checks passed'
