-- The cash book in two parts: money in hand (cash) and money in the bank
-- (bank, bKash, Nagad, Rocket), plus a sheet with every day's opening, in, out
-- and closing, and what buyers owe and suppliers are owed that evening.
-- Run once in the Supabase SQL editor (after 20261231000000_milk_stock.sql).

-- Where the money went or came from. Everything saved before now is cash.
alter table public.sales           add column account text not null default 'cash' check (account in ('cash', 'bank'));
alter table public.transactions    add column account text not null default 'cash' check (account in ('cash', 'bank'));
alter table public.staff_payments  add column account text not null default 'cash' check (account in ('cash', 'bank'));
alter table public.inventory_moves add column account text not null default 'cash' check (account in ('cash', 'bank'));
alter table public.cash_entries    add column account text not null default 'cash' check (account in ('cash', 'bank'));
alter table public.cash_openings   add column bank_amount numeric(14, 2) not null default 0 check (bank_amount between -999999999 and 999999999);

-- deposit: cash put in the bank; withdraw: cash taken out of the bank.
alter table public.cash_entries drop constraint cash_entries_kind_check;
alter table public.cash_entries add constraint cash_entries_kind_check check (kind in ('put', 'take', 'count', 'deposit', 'withdraw'));

create or replace view public.cash_ledger with (security_invoker = true) as
select l.farm_id, l.txn_date as cash_date,
       (case l.txn_type when 'income' then l.amount else -l.amount end)::numeric(14, 2) as amount,
       l.source, l.category, l.description, l.source_id,
       coalesce(x.account, w.account, 'cash') as account
  from public.finance_ledger l
  left join public.transactions x on l.source = 'manual' and x.id = l.source_id
  left join public.staff_payments w on l.source = 'salary' and w.id = l.source_id
 where l.source not in ('sale', 'inventory')
union all
select s.farm_id, s.sale_date, s.paid_amount::numeric(14, 2), 'sale', s.product, b.name, s.id, s.account
  from public.sales s
  left join public.buyers b on b.id = s.buyer_id
 where s.paid_amount > 0
union all
select p.farm_id, p.pay_date, p.amount::numeric(14, 2), 'buyer_payment', null, b.name, p.id,
       case when p.method in ('bkash', 'nagad', 'rocket', 'bank') then 'bank' else 'cash' end
  from public.buyer_payments p
  left join public.buyers b on b.id = p.buyer_id
union all
select m.farm_id, m.move_date,
       (case m.move_type when 'return' then 1 else -1 end * coalesce(m.paid_amount, m.total_cost))::numeric(14, 2),
       case m.move_type when 'return' then 'inventory_return' else 'inventory' end, null, i.name, m.id, m.account
  from public.inventory_moves m
  join public.inventory_items i on i.id = m.item_id
 where m.move_type in ('purchase', 'return') and coalesce(m.paid_amount, m.total_cost) > 0
union all
select p.farm_id, p.pay_date, (-p.amount)::numeric(14, 2), 'supplier_payment', null, s.name, p.id,
       case when p.method in ('bkash', 'nagad', 'rocket', 'bank') then 'bank' else 'cash' end
  from public.supplier_payments p
  join public.suppliers s on s.id = p.supplier_id
union all
select e.farm_id, e.entry_date, (case e.kind when 'take' then -e.amount else e.amount end)::numeric(14, 2),
       'cash_' || e.kind, null, e.notes, e.id, e.account
  from public.cash_entries e where e.kind in ('put', 'take', 'count')
union all
select e.farm_id, e.entry_date, (case e.kind when 'deposit' then -e.amount else e.amount end)::numeric(14, 2),
       'cash_' || e.kind, null, e.notes, e.id, 'cash'
  from public.cash_entries e where e.kind in ('deposit', 'withdraw')
union all
select e.farm_id, e.entry_date, (case e.kind when 'deposit' then e.amount else -e.amount end)::numeric(14, 2),
       'bank_' || e.kind, null, e.notes, e.id, 'bank'
  from public.cash_entries e where e.kind in ('deposit', 'withdraw');

-- Money in one account on the morning of p_day (null: not set up, or before the start).
create function public.account_balance(p_farm uuid, p_day date, p_account text)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  select case p_account when 'bank' then o.bank_amount else o.amount end
         + coalesce((select sum(l.amount) from public.cash_ledger l
                      where l.farm_id = p_farm and l.account = p_account and l.cash_date >= o.start_date and l.cash_date < p_day), 0)
    from public.cash_openings o
   where o.farm_id = p_farm and o.start_date <= p_day;
$$;

-- One row for every day from p_from to p_to, also days without any entry.
create function public.cash_sheet(p_farm uuid, p_from date, p_to date)
returns table (
  day date,
  cash_open numeric, cash_in numeric, cash_out numeric, cash_close numeric,
  receivable numeric, payable numeric,
  bank_open numeric, bank_in numeric, bank_out numeric, bank_close numeric
)
language sql
stable
security invoker
set search_path = ''
as $$
  with o as (
    select greatest(p_from, c.start_date) as first_day
      from public.cash_openings c where c.farm_id = p_farm
  ), start as (
    select o.first_day, public.account_balance(p_farm, o.first_day, 'cash') as cash, public.account_balance(p_farm, o.first_day, 'bank') as bank from o
  ), days as (
    select g::date as day from start, generate_series(start.first_day, least(p_to, start.first_day + 400), interval '1 day') g
  ), moved as (
    select l.cash_date as day,
           sum(l.amount) filter (where l.account = 'cash' and l.amount > 0) as ci,
           -sum(l.amount) filter (where l.account = 'cash' and l.amount < 0) as co,
           sum(l.amount) filter (where l.account = 'bank' and l.amount > 0) as bi,
           -sum(l.amount) filter (where l.account = 'bank' and l.amount < 0) as bo
      from public.cash_ledger l, start
     where l.farm_id = p_farm and l.cash_date between start.first_day and p_to
     group by l.cash_date
  ), run as (
    select d.day, coalesce(m.ci, 0) as ci, coalesce(m.co, 0) as co, coalesce(m.bi, 0) as bi, coalesce(m.bo, 0) as bo,
           start.cash + sum(coalesce(m.ci, 0) - coalesce(m.co, 0)) over (order by d.day) as cc,
           start.bank + sum(coalesce(m.bi, 0) - coalesce(m.bo, 0)) over (order by d.day) as bc
      from days d cross join start left join moved m on m.day = d.day
  ), buyer as (
    select s.buyer_id as who, s.sale_date as day, s.amount - s.paid_amount as due from public.sales s where s.farm_id = p_farm and s.buyer_id is not null
    union all
    select p.buyer_id, p.pay_date, -p.amount from public.buyer_payments p where p.farm_id = p_farm
  ), supplier as (
    select s.id as who, '-infinity'::date as day, s.opening_due as due from public.suppliers s where s.farm_id = p_farm
    union all
    select m.supplier_id, m.move_date, case m.move_type when 'return' then -1 else 1 end * (m.total_cost - coalesce(m.paid_amount, m.total_cost))
      from public.inventory_moves m where m.farm_id = p_farm and m.supplier_id is not null and m.total_cost is not null
    union all
    select p.supplier_id, p.pay_date, -p.amount from public.supplier_payments p where p.farm_id = p_farm
  )
  -- Paid in advance is not a due, so each buyer and supplier counts from zero up.
  select r.day, r.cc - r.ci + r.co, r.ci, r.co, r.cc,
         coalesce((select sum(greatest(b.due, 0)) from (select sum(x.due) as due from buyer x where x.day <= r.day group by x.who) b), 0),
         coalesce((select sum(greatest(b.due, 0)) from (select sum(x.due) as due from supplier x where x.day <= r.day group by x.who) b), 0),
         r.bc - r.bi + r.bo, r.bi, r.bo, r.bc
    from run r
   order by r.day;
$$;
revoke execute on function public.account_balance(uuid, date, text), public.cash_sheet(uuid, date, date) from public, anon;
grant execute on function public.account_balance(uuid, date, text), public.cash_sheet(uuid, date, date) to authenticated;

notify pgrst, 'reload schema';
