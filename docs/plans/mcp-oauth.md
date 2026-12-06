# MCP OAuth: sign in to the wallet from a Claude connector

**Owner:** Anano · **Review:** Ilo (auth owner) before merging · **Branch:** `mcp-oauth`

## What it does

Anyone can add the wallet as a custom connector in claude.ai, Claude Desktop or the Claude mobile app.
Claude opens our sign-in page, the person signs in with **their own** wallet account and approves.
From then on Claude calls the MCP tools as that person.

Supabase's OAuth 2.1 server (beta) issues the tokens, registers Claude automatically (dynamic client
registration) and does PKCE. We built the two pieces it doesn't provide: the resource-server side of
`/api/mcp` and the consent page.

This changes **decision 15**: the per-user secret (`Authorization: Bearer <secret>`) stays as a second
way in, for Claude Code and scripts. OAuth is the way in for connectors.

## How it fits together

1. Claude calls `POST /api/mcp` without a token and gets **401** with
   `WWW-Authenticate: Bearer resource_metadata="<APP_URL>/.well-known/oauth-protected-resource/api/mcp"`.
2. Claude reads that metadata (`app/.well-known/oauth-protected-resource/[[...path]]/route.ts`), which
   names Supabase Auth (`<SUPABASE_URL>/auth/v1`) as the authorization server.
3. Claude registers itself with Supabase and sends the browser to Supabase's authorize endpoint.
   Supabase sends it on to `<Site URL>/oauth/consent?authorization_id=…`.
4. `/oauth/consent` (`app/(wallet)/oauth/consent/`): signed out → `/sign-in?next=…` and back; signed in →
   shows who is asking, what the agent can and can't do, and **Approve / Deny**. Supabase returns the
   browser to `https://claude.ai/api/mcp/auth_callback` with a code.
5. Claude swaps the code for a Supabase access token and calls `/api/mcp` with it. The route
   (`lib/mcp/oauth.ts`, `userIdFromOAuthToken`) checks it with Supabase, requires the `client_id` claim
   (only OAuth-issued tokens) and a confirmed email, and maps it to the `users` row.

**Safety:** the wallet API (`lib/auth/currentUser.ts`) refuses tokens that carry `client_id`, so the
agent's token can't sign mandates, confirm orders or do anything a human does. Sign-in's `next` only
ever returns to `/oauth/consent?authorization_id=<uuid>` (`safeConsentReturn`), so it is not an open
redirect.

## Setup (once, by whoever has the Supabase and Vercel dashboards)

### Supabase dashboard

1. **Authentication → OAuth Server**
   - Turn on **Enable the Supabase OAuth Server**.
   - **Authorization Path:** `/oauth/consent`
   - Turn on **Allow Dynamic OAuth Apps** (dynamic client registration). Claude needs this to
     register itself.
2. **Authentication → URL Configuration**
   - **Site URL:** `https://shemomeyida.vercel.app`. The consent page is Site URL + Authorization Path,
     so this must be the live site.
   - **Redirect URLs:** keep the existing ones. Claude's callback is registered by Claude itself
     (`https://claude.ai/api/mcp/auth_callback`), not here.
3. **Project Settings → JWT Keys:** asymmetric signing keys (RS256/ES256) are recommended for the OAuth
   server. Our code checks tokens by asking Supabase (`getUser`), so it works either way.

Check: `https://<project>.supabase.co/.well-known/oauth-authorization-server/auth/v1` should return
JSON instead of `"OAuth server is disabled"`.

### Vercel

- `APP_URL=https://shemomeyida.vercel.app` (the metadata's `resource` must equal the connector URL exactly).
- The usual `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`.
- Deploy a build that includes this branch.

Check:
- `https://shemomeyida.vercel.app/.well-known/oauth-protected-resource/api/mcp` shows
  `"resource":"https://shemomeyida.vercel.app/api/mcp"`.
- `POST https://shemomeyida.vercel.app/api/mcp` without a token → 401 with the `WWW-Authenticate` header.

### Claude

1. claude.ai → **Settings → Connectors → Add custom connector**.
2. Name: `შემომეყიდა`. URL: `https://shemomeyida.vercel.app/api/mcp`. Leave the OAuth client ID and
   secret empty (Claude registers automatically).
3. **Connect** → the wallet's sign-in page opens → sign in → **ნებართვა** (Approve).
4. In a chat, turn the connector on and ask "ვინ ვარ?" (`whoami` should return your wallet user).

The connector then shows up in Claude Desktop and the mobile app for the same account. Each person
who adds it signs in with their own wallet account.

## Tested

- Unit: `lib/mcp/oauth.test.ts` (token mapping, wallet-token refusal, safe `next`),
  `lib/auth/currentUser.test.ts` (wallet API refuses OAuth tokens), `lib/auth/supabase.test.ts`.
- Local: 401 + header; metadata at both URLs; consent page sends signed-out users to sign-in with
  `next`; bad ids and foreign `next` values are ignored; the per-user secret still works.
- **Not tested yet:** the full round trip with Claude, which needs the Supabase OAuth server turned on
  and the live site deployed.

## Known limits

- Supabase's OAuth server is in beta.
- Scopes are not used: an approved connector can use every MCP tool. Limits still come from the
  mandate and the gateway.
- People revoke access from Claude's connector settings. A "connected apps" list in the wallet
  (`supabase.auth.oauth.listGrants` / `revokeGrant`) is not built.
