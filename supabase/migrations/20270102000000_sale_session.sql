-- Which milking a milk sale came from (morning or evening), for the monthly milk
-- account. Empty: the whole day's milk, or a sale saved before this was asked.
-- Run once in the Supabase SQL editor (after 20270101000000_cash_and_bank.sql).
alter table public.sales add column if not exists session text;
alter table public.sales drop constraint if exists sales_session_check;
alter table public.sales add constraint sales_session_check
  check (session is null or (product = 'milk' and session in ('morning', 'evening')));

notify pgrst, 'reload schema';
