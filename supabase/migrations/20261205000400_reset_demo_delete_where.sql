-- U6: reset_demo() failed with SQLSTATE 21000 when called through the API (db().rpc).
-- Supabase loads the safeupdate extension for PostgREST sessions, and it refuses a DELETE without
-- a WHERE clause ("DELETE requires a WHERE clause"). The only such statement is "delete from products".
-- Same function, same signature and behaviour; only that line now has "where true".
-- Forward-only: 20261205000100_init.sql is applied and stays unchanged.

create or replace function reset_demo(p_demo_email text) returns void
language plpgsql
set search_path = public
as $$
declare
  v_card_id text;
begin
  if p_demo_email is null or p_demo_email = '' then
    raise exception 'reset_demo needs a demo email';
  end if;

  -- No "restart identity": service_role does not own audit_log_seq_seq, and the hash chain does not need seq to restart.
  truncate purchases, approvals, shop_orders, audit_log, used_action_links, standing_orders cascade;

  insert into users (id, email)
  values ('user-demo', p_demo_email)
  on conflict (id) do update set email = excluded.email;

  select id into v_card_id
    from cards
   where user_id = 'user-demo' and status = 'active';

  if v_card_id is null then
    insert into cards (user_id, provider, card_token_enc, masked_card, status)
    values ('user-demo', 'mock', 'mock-token-user-demo', '4444 **** **** 6666', 'active')
    returning id into v_card_id;
  end if;

  update mandates set status = 'revoked' where user_id = 'user-demo' and status = 'active';

  insert into mandates (id, user_id, card_id, monthly_limit, allowed_shops, expires_at, status, signed_at)
  values ('mandate-demo', 'user-demo', v_card_id, 100000, array['shop-a', 'shop-b'],
          '2026-12-31T23:59:59Z', 'active', now())
  on conflict (id) do update
    set user_id       = excluded.user_id,
        card_id       = excluded.card_id,
        monthly_limit = excluded.monthly_limit,
        allowed_shops = excluded.allowed_shops,
        expires_at    = excluded.expires_at,
        status        = excluded.status,
        signed_at     = excluded.signed_at;

  delete from products where true;
  insert into products (id, shop_id, name, model, condition, price, delivery_fee,
                        currency, in_stock, description, visible, updated_at)
  select id, shop_id, name, model, condition, price, delivery_fee,
         currency, in_stock, description, visible, now()
    from seed_products;
end;
$$;

revoke execute on function reset_demo(text) from public, anon, authenticated;
grant  execute on function reset_demo(text) to service_role;
