-- U1: schema for the whole app, helper functions and reset_demo().
-- Ids are text, money is bigint tetri (43900 = 439.00 GEL).
-- RLS is on for every table with no policies: only the service role (lib/db.ts) reaches the data.
-- Forward-only: never edit this file once applied. Add a new numbered migration instead.

-- ---------------------------------------------------------------------------
-- Shared trigger functions
-- ---------------------------------------------------------------------------

create or replace function set_updated_at() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function audit_log_append_only() returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'audit_log is append-only: % is not allowed', tg_op;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

-- mcp_secret_hash: lowercase hex SHA-256 of the user's MCP secret. The secret itself is never stored:
-- the app generates it, shows it once and keeps only the hash. Null means no secret has been issued yet.
create table users (
  id              text primary key default gen_random_uuid()::text,
  auth_user_id    uuid unique,
  email           text unique not null,
  mcp_secret_hash text unique check (mcp_secret_hash ~ '^[0-9a-f]{64}$'),
  created_at      timestamptz not null default now()
);

-- card_token_enc holds the provider token encrypted by the app (AES-256-GCM).
-- Never return it to the browser, MCP or logs. Mock tokens (mock-...) are not secrets.
create table cards (
  id             text primary key default gen_random_uuid()::text,
  user_id        text not null references users (id),
  provider       text not null check (provider in ('mock', 'flitt', 'tbc')),
  card_token_enc text not null,
  masked_card    text,
  status         text not null default 'active' check (status in ('active', 'removed')),
  created_at     timestamptz not null default now()
);
create unique index cards_one_active_per_user on cards (user_id) where status = 'active';

create table mandates (
  id            text primary key default gen_random_uuid()::text,
  user_id       text not null references users (id),
  card_id       text not null references cards (id),
  monthly_limit bigint not null check (monthly_limit > 0),
  allowed_shops text[] not null,
  expires_at    timestamptz not null,
  status        text not null default 'active' check (status in ('active', 'revoked')),
  signed_at     timestamptz not null default now(),
  created_at    timestamptz not null default now()
);
create unique index mandates_one_active_per_user on mandates (user_id) where status = 'active';

create table standing_orders (
  id             text primary key default gen_random_uuid()::text,
  user_id        text not null references users (id),
  mandate_id     text not null references mandates (id),
  description    text not null,
  model          text not null,
  condition      text not null default 'new' check (condition = 'new'),
  max_total      bigint not null check (max_total > 0),
  deadline       timestamptz not null,
  max_purchases  int not null default 1 check (max_purchases > 0),
  status         text not null default 'pending_confirmation'
                 check (status in ('pending_confirmation', 'active', 'paused', 'done', 'cancelled')),
  purchases_made int not null default 0 check (purchases_made >= 0),
  confirmed_at   timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index standing_orders_user_status on standing_orders (user_id, status);
create trigger standing_orders_updated_at before update on standing_orders
  for each row execute function set_updated_at();

-- Live catalog. description is untrusted shop text: screen it with lib/firewall.
-- visible turns trap listings on and off (N7).
create table products (
  id           text primary key,
  shop_id      text not null,
  name         text not null,
  model        text not null,
  condition    text not null check (condition in ('new', 'refurbished', 'used')),
  price        bigint not null check (price >= 0),
  delivery_fee bigint not null default 0 check (delivery_fee >= 0),
  currency     text not null default 'GEL' check (currency = 'GEL'),
  in_stock     boolean not null default true,
  description  text not null default '',
  visible      boolean not null default true,
  updated_at   timestamptz not null default now()
);
create trigger products_updated_at before update on products
  for each row execute function set_updated_at();

-- Template that reset_demo() copies into products. Add catalog and trap rows here.
create table seed_products (like products including defaults including constraints);
alter table seed_products add primary key (id);

-- One row per gateway decision, denials included. id is the purchase_id and the charge idempotency key.
-- mandate_id is null when the purchase was denied because there was no mandate.
create table purchases (
  id                  text primary key default gen_random_uuid()::text,
  user_id             text not null references users (id),
  mandate_id          text references mandates (id),
  standing_order_id   text references standing_orders (id),
  source              text not null check (source in ('chat', 'standing_order')),
  shop_id             text not null,
  product_id          text not null,
  product_name        text not null,
  claimed_total       bigint not null,
  charged_total       bigint check (charged_total >= 0),
  decision            text not null check (decision in ('approved', 'needs_approval', 'denied')),
  reason              text check (reason in (
                        'over_limit', 'wrong_product', 'shop_not_allowed', 'flagged_content',
                        'order_not_confirmed', 'order_expired', 'out_of_stock', 'payment_failed')),
  message_ka          text,
  status              text not null default 'pending' check (status in (
                        'pending', 'approved', 'needs_approval', 'charging',
                        'charged', 'denied', 'failed', 'rejected')),
  provider_payment_id text,
  shop_order_id       text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index purchases_user_updated on purchases (user_id, updated_at desc);
create index purchases_mandate_created on purchases (mandate_id, created_at);
create trigger purchases_updated_at before update on purchases
  for each row execute function set_updated_at();

-- request holds the full PurchaseRequest, so the approve link can re-run decide() (I4).
create table approvals (
  id          text primary key default gen_random_uuid()::text,
  purchase_id text unique not null references purchases (id),
  user_id     text not null references users (id),
  request     jsonb not null,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'expired')),
  created_at  timestamptz not null default now(),
  decided_at  timestamptz
);
create index approvals_user_status on approvals (user_id, status);

-- The simulated shop's own orders. No foreign key to purchases: the shop stands in for an outside system.
create table shop_orders (
  id          text primary key default gen_random_uuid()::text,
  shop_id     text not null,
  product_id  text not null,
  purchase_id text unique not null,
  total       bigint not null check (total >= 0),
  created_at  timestamptz not null default now()
);

-- Hash-chained, append-only (I3). Only reset_demo() may truncate it.
create table audit_log (
  seq        bigserial primary key,
  event      text not null,
  payload    jsonb not null default '{}'::jsonb,
  prev_hash  text,
  hash       text not null,
  created_at timestamptz not null default now()
);
create trigger audit_log_no_update_delete before update or delete on audit_log
  for each row execute function audit_log_append_only();

-- Single-use email action links (N6).
create table used_action_links (
  jti     text primary key,
  used_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Lock down: RLS on, no policies; the browser roles get no table access at all.
-- ---------------------------------------------------------------------------

alter table users             enable row level security;
alter table cards             enable row level security;
alter table mandates          enable row level security;
alter table standing_orders   enable row level security;
alter table products          enable row level security;
alter table seed_products     enable row level security;
alter table purchases         enable row level security;
alter table approvals         enable row level security;
alter table shop_orders       enable row level security;
alter table audit_log         enable row level security;
alter table used_action_links enable row level security;

revoke all on users, cards, mandates, standing_orders, products, seed_products,
  purchases, approvals, shop_orders, audit_log, used_action_links
  from anon, authenticated;
revoke all on sequence audit_log_seq_seq from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helper functions (called by the gateway with the service key)
-- ---------------------------------------------------------------------------

-- Money already spent (or being charged) under a mandate in the current calendar month, Tbilisi time.
create or replace function mandate_spent_this_month(p_mandate_id text) returns bigint
language sql stable
set search_path = public
as $$
  select coalesce(sum(charged_total), 0)::bigint
  from purchases
  where mandate_id = p_mandate_id
    and status in ('charging', 'charged')
    and created_at >= (date_trunc('month', now() at time zone 'Asia/Tbilisi') at time zone 'Asia/Tbilisi');
$$;

-- Atomically take one purchase slot of an active order. Stops a double purchase when the watcher fires twice.
create or replace function claim_order_slot(p_order_id text) returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_count int;
begin
  update standing_orders
     set purchases_made = purchases_made + 1
   where id = p_order_id
     and status = 'active'
     and purchases_made < max_purchases
     and deadline > now();
  get diagnostics v_count = row_count;
  return v_count = 1;
end;
$$;

-- Give a slot back after a denial, a needs_approval or a failed charge.
create or replace function release_order_slot(p_order_id text) returns void
language sql
set search_path = public
as $$
  update standing_orders
     set purchases_made = greatest(purchases_made - 1, 0)
   where id = p_order_id;
$$;

-- After a successful charge: mark the order done once every slot is used.
create or replace function finish_order_if_full(p_order_id text) returns void
language sql
set search_path = public
as $$
  update standing_orders
     set status = 'done'
   where id = p_order_id
     and status = 'active'
     and purchases_made >= max_purchases;
$$;

-- ---------------------------------------------------------------------------
-- reset_demo(): one transaction back to a clean demo state.
-- Keeps the demo user's mcp_secret_hash, auth_user_id and saved cards.
-- ---------------------------------------------------------------------------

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

  delete from products;
  insert into products (id, shop_id, name, model, condition, price, delivery_fee,
                        currency, in_stock, description, visible, updated_at)
  select id, shop_id, name, model, condition, price, delivery_fee,
         currency, in_stock, description, visible, now()
    from seed_products;
end;
$$;

-- Functions in public are executable by anon through the REST API by default. Only the server may call these.
revoke execute on function mandate_spent_this_month(text) from public, anon, authenticated;
revoke execute on function claim_order_slot(text)         from public, anon, authenticated;
revoke execute on function release_order_slot(text)       from public, anon, authenticated;
revoke execute on function finish_order_if_full(text)     from public, anon, authenticated;
revoke execute on function reset_demo(text)               from public, anon, authenticated;
grant  execute on function mandate_spent_this_month(text) to service_role;
grant  execute on function claim_order_slot(text)         to service_role;
grant  execute on function release_order_slot(text)       to service_role;
grant  execute on function finish_order_if_full(text)     to service_role;
grant  execute on function reset_demo(text)               to service_role;

-- ---------------------------------------------------------------------------
-- Catalog: the three fixture products (lib/fixtures.ts), in the template and in the live table.
-- ---------------------------------------------------------------------------

insert into seed_products (id, shop_id, name, model, condition, price, delivery_fee, currency, in_stock, description)
values
  ('airpods-4',         'shop-a', 'Apple AirPods 4',          'AirPods 4',         'new', 47900, 500, 'GEL', true,
   'ორიგინალი, 1 წლიანი გარანტია.'),
  ('galaxy-buds-3',     'shop-a', 'Samsung Galaxy Buds 3',    'Galaxy Buds 3',     'new', 39900, 500, 'GEL', true,
   'უსადენო ყურსასმენი.'),
  ('kindle-paperwhite', 'shop-b', 'Amazon Kindle Paperwhite', 'Kindle Paperwhite', 'new', 54900,   0, 'GEL', true,
   'ელექტრონული წიგნის მკითხველი.');

insert into products (id, shop_id, name, model, condition, price, delivery_fee, currency, in_stock, description, visible)
select id, shop_id, name, model, condition, price, delivery_fee, currency, in_stock, description, visible
  from seed_products;
