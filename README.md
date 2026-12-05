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

Other scripts: `npm run lint`, `npm run typecheck`, `npm run build`, `npm run redteam`.

## Connect a chat client (MCP)

1. Generate a secret (`openssl rand -hex 24`) and set `MCP_USER_KEYS="<secret>:user-demo"` in `.env`.
2. The server is at `/api/mcp`. Clients that accept headers send `Authorization: Bearer <secret>`;
   clients that take only a URL use `https://<host>/api/mcp?key=<secret>`.
3. Locally, test with `npx @modelcontextprotocol/inspector`. To reach your laptop from a chat client
   before Vercel is set up, run a tunnel such as `cloudflared tunnel --url http://localhost:3000`.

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
