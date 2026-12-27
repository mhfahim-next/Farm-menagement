  -- =====================================================================
  -- Staff salary as one running account per worker.
  --
  -- Until now each month was worked out on its own, so an unpaid balance or a
  -- big advance never carried into the next month. The app now adds up every
  -- month from a starting month: salary earned − salary and advances paid.
  --
  --   ledger_start     first month counted (null: the month of the first
  --                    payment, or this month if there is none)
  --   opening_balance  what stood before that month: + the farm owed the
  --                    worker, − the worker had taken in advance
  --   left_date        the day the worker stopped; no salary after that
  -- =====================================================================

  alter table public.staff
    add column ledger_start date
      check (ledger_start is null or ledger_start = date_trunc('month', ledger_start)::date),
    add column opening_balance numeric(12, 2) not null default 0
      check (abs(opening_balance) <= 100000000),
    add column left_date date;

  -- Workers already marked as not working: count them as gone from the day the
  -- row was last changed (the owner can correct it on the worker's page).
  update public.staff set left_date = updated_at::date where not active and left_date is null;
