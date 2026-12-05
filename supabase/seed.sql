-- Ujera (U1): back to a clean demo state: the demo user with a card, one active mandate and the catalog.
-- Safe to run again: it keeps the demo user's mcp_secret, sign-in link and saved cards.
--
-- Run it in one of these ways (never commit the real email):
--   Supabase SQL Editor:  select reset_demo('you@example.com');
--   psql:                 psql "$DATABASE_URL" -c "set app.demo_email = 'you@example.com'" -f supabase/seed.sql
--   Local Supabase CLI:   npx supabase db reset   (runs this file with the default email)
select reset_demo(coalesce(nullif(current_setting('app.demo_email', true), ''), 'demo@example.com'));
