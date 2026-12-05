# შემომეყიდა · Shemomeyida

Standing orders for AI agents. You set the limits and the condition once, and the
agent buys inside them while you are away. GAIA National AI Hackathon, 5–6 December 2026.

**The model proposes, code decides:** every purchase — from chat or from a standing
order — passes through one gateway (`lib/gateway`) that no prompt can change.

## Run

```bash
npm install
cp .env.example .env   # fill in values; never commit .env
npm run dev            # http://localhost:3000
npm run watcher        # in a second terminal: pings the watcher every 5 s
```

`APP_URL` must point at this app (for `npm run dev`: `http://localhost:3000`). The wallet reaches
the shops over HTTP at `${APP_URL}/api/shop`, as it would a real shop.

Other scripts: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run redteam`.

### Reset the demo between rehearsals

```bash
npm run reset            # dry run: shows what would be wiped, changes nothing
npm run reset -- --yes   # stop `npm run watcher` first, and tell the team
```

It calls `reset_demo()` on the database in `.env` (needs `DEMO_USER_EMAIL`). It wipes purchases,
standing orders, approvals, shop orders, audit rows and used email links **for every user**, copies
`seed_products` back into `products`, and re-signs `mandate-demo` (1000.00 ₾ a month, `shop-a` and
`shop-b`) on the demo user's active card. The demo user's MCP secret, sign-in link and saved card are
kept. It prints every check, and exits with 1 if any fails or the whole run took more than 10 s. If
`DEMO_USER_EMAIL` differs from the demo user's current email, `--yes` refuses; add `--new-email` only
to change it on purpose.

**The demo account is `user-demo`, and `DEMO_USER_EMAIL` is the presenter's sign-in address.** Order
matters:
1. Put the presenter's address in `DEMO_USER_EMAIL` and run `npm run reset -- --yes`, so `user-demo`
   has that address.
2. Only then does the presenter sign up with it and confirm the email. The link trigger
   (`20261205000300_link_verified_auth_users.sql`) then links the sign-in to `user-demo`, which keeps
   its MCP secret, card and mandate.

The link trigger has to be applied to the Supabase project for step 2 to work. The dry run shows
whether `user-demo` is linked yet. Once it is linked, the reset refuses to change its email.

**If the presenter confirmed first**, the trigger made an extra `users` row with that address, and the
reset refuses to run. To recover, someone with the Supabase SQL editor does the following:
1. Find the extra row: `select id, auth_user_id from users where lower(email) = lower('<presenter address>') and id <> 'user-demo';`
2. Delete it and what it owns, in one transaction (type the address in the editor, never in a file):
   ```sql
   begin;
   delete from approvals       where user_id = '<extra id>';
   delete from purchases       where user_id = '<extra id>';
   delete from standing_orders where user_id = '<extra id>';
   delete from mandates        where user_id = '<extra id>';
   delete from cards           where user_id = '<extra id>';
   delete from users           where id      = '<extra id>';
   commit;
   ```
3. Run `npm run reset -- --yes`, so `user-demo` gets the address.
4. Link the sign-in by hand, because confirming again doesn't fire the trigger:
   `update users set auth_user_id = '<auth_user_id from step 1>' where id = 'user-demo' and auth_user_id is null;`

The presenter then signs in as `user-demo`. Run `npm run reset` (dry run) to check that it says
"sign-in linked".

## Connect the chat agent (MCP)

The demo agent is **Claude Code**, connected to the wallet's MCP server at `/api/mcp`.
The server reads the per-user secret **only from a header** (`Authorization: Bearer <secret>`
or `x-mcp-secret`), never from the URL, so it never lands in logs.

1. Give yourself a secret. Either:
   - **With the shared database** (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`; ask Ujera privately):
     generate a secret and its hash with the command in `supabase/seed.sql`, store only the hash in
     `users.mcp_secret_hash` for `user-demo`, and keep the secret for step 3. Also add it to `.env` as
     `MCP_USER_KEYS=<secret>:user-demo` so the command in step 3 can read it (this value is ignored by
     the server while Supabase is configured).
   - **Without database keys:** `echo "MCP_USER_KEYS=$(openssl rand -hex 24):user-demo" >> .env`.
     The server uses `MCP_USER_KEYS` only when Supabase is not configured.
2. Start the app: `npm run dev`
3. From the repo folder, add the server to Claude Code (local scope, so the secret stays out of git):

   ```bash
   claude mcp add --transport http shemomeyida http://localhost:3000/api/mcp --header "Authorization: Bearer $(sed -n 's/^MCP_USER_KEYS=\(.*\):user-demo$/\1/p' .env)"
   ```

4. Run `claude`, type `/mcp` to check it is connected, then ask it to call `whoami`.

Never use `--scope project` here: it would write the secret into `.mcp.json` in this public repo.
For a deployed server, use the same command with the Vercel URL.

## Stack

Next.js (App Router, TypeScript) · Tailwind · Supabase (Postgres + sign-in) ·
MCP TypeScript SDK · Nodemailer (Gmail) · Flitt test mode (mock adapter by default) ·
Vercel deploys `main`.

## Layout

| Path | Owner | What |
| --- | --- | --- |
| `app/(wallet)` | Anano | Wallet: activity feed, sign-in, setup, standing orders |
| `app/api/mcp`, `lib/mcp` | Anano | MCP server and the five tools |
| `components` | Anano | Shared UI |
| `lib/gateway`, `app/api/gateway` | Ilo | Purchase decision, checks, hash-chained audit log |
| `lib/firewall`, `redteam` | Ilo | Injection screening, attack cases |
| `lib/payments`, `app/api/payments` | Ujera | Payment adapter (mock, Flitt) |
| `supabase`, `lib/db.ts`, `app/api/wallet` | Ujera | Schema, seed, wallet data routes |
| `lib/auth`, `app/api/auth` | Ilo | Who is calling (`getCaller`, `requireHuman`, `requireUser`), `GET /api/auth/me` |
| `lib/wallet` | Ujera | Card, mandate and standing-order data functions |
| `app/shop`, `app/api/shop` | Nino | Mock shop, catalog, price editor |
| `lib/watcher`, `app/api/watcher`, `scripts` | Nino | Standing-order watcher |
| `lib/email`, `app/api/email` | Nino | Emails and signed action links |
| `docs` | Elene | Pitch, demo script |

`lib/contracts.ts` holds the shared types — everyone imports from it. Announce changes
to it (or to the schema) before merging. `lib/fixtures.ts` holds stub products and a
mandate so nobody waits for the database.

## Working rules

- One short branch per task (`a2-mcp-tools`), merge to `main` often.
- Money is integer tetri (`43900` = 439.00 ₾). Use `lib/money.ts` to format.
- Database access only from server routes with the service key.
- The repo is public: never commit `.env`. `.env.example` lists names only.
