-- The purchases.reason check from 20261205000100_init.sql lists only the first 8 ReasonCode values.
-- lib/contracts.ts has since added mandate_inactive (I1) and rate_limited (I8). An insert with either
-- fails with SQLSTATE 23514, so a denial for a missing, revoked or expired mandate is never saved and
-- never reaches the wallet feed.
-- This replaces the check with one that lists every ReasonCode. No column changes; reason stays nullable.
-- lib/wallet/migrations.test.ts keeps this list equal to the ReasonCode values.
-- Forward-only: 20261205000100_init.sql is applied and stays unchanged.

-- The init migration declared the check inline, so Postgres named it. Drop it by what it checks,
-- not by a guessed name, so the old, narrower check can't stay behind next to the new one.
do $$
declare
  v_name text;
begin
  for v_name in
    select conname
    from pg_constraint
    where conrelid = 'public.purchases'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%reason%'
  loop
    execute format('alter table public.purchases drop constraint %I', v_name);
  end loop;
end
$$;

alter table public.purchases
  add constraint purchases_reason_check check (reason in (
    'over_limit', 'wrong_product', 'shop_not_allowed', 'flagged_content',
    'order_not_confirmed', 'order_expired', 'out_of_stock', 'payment_failed',
    'mandate_inactive', 'rate_limited'));
