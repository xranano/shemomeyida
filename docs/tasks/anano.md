# Anano: tasks

MCP server, agent, wallet site, design. Tick a box when its "done when" check passes.

**My files:** `app/(wallet)/*`, `app/api/mcp/route.ts`, `lib/mcp/tools.ts`, `components/`

**Deadline:** A1–A7 must work for the X1 run-through, Saturday 18:30.

**Order:** A1 → A2 → A4 first (they need only the stubs already on `main`). Build A5–A7
against the mock adapter while waiting for Ujera's U3/U4. Then A3, then A8–A9.

**Status (Sat 5 Dec, main `260bd51`):** done A2, A3, A4, A6, A7, A8 · partly A1 (deployed, connection check left), A5 (real Flitt left) · not started A9 (waits for E4).

## What's left from my side (Sun 6 Dec, main `7c170fc`)

Since the status above: the wallet pages follow the design canvas (header, activity, orders, card + mandate), buttons have press feedback, and `buy_now` sends the purchase email (`notifyPurchase` after `decide()`).

### Now, on local (`npm run dev`, http://localhost:3000)

1. ✅ **Emails send from local (6 Dec):** with the Gmail settings in `.env`, `notifyPurchase` sent "purchase made", "purchase denied" and "approval needed", and all four sample emails (`npm run email:test`) arrived. Left: a real chat `buy_now` can only send "purchase made" until Ilo's I1 replaces the stub `decide()`; re-check denied and approval-needed then.
2. **X1 on local (walked 6 Dec, blocked at the gateway):** chat tool `create_standing_order` → `pending_confirmation` ✅ · confirm (`transitionOrder … "human"`, the same call as the `/orders` button) → active with `confirmed_at` ✅ · tick at 304 ₾ buys nothing ✅ · price dropped to 245 + 5 ₾ → watcher fires once, does not re-fire ✅ · gateway answers `approved` but it is the stub `decide()`: no charge, no `purchases` row, `purchases_made` stays 0, so the feed shows nothing ❌. Needs Ilo's I1/I2 (`processPurchase`: decide → charge → shop order → record). Not tested by hand: clicking "დადასტურება" on `/orders` while signed in as the demo user.
3. **A3 email TODO:** `lib/mcp/order-tools.ts:161` still says to send an order confirmation email, but Nino's `notify.ts` says orders are confirmed in the wallet with no email. Agree with Nino, then remove the TODO or add the email.
4. **Design canvas leftovers (6 Dec):** ✅ phone "confirm order" screen at `/orders/<id>` · ✅ `/terms` and `/privacy`, linked from sign-up (Georgian copy still to be checked) · ⏭ mandate categories skipped for the demo: products have no category, so nothing could enforce them (would need Ujera's catalog column, a mandate column and Ilo's gateway check).
5. **Approve/reject on the activity card:** the design has the buttons, but `app/api/email/action` (Nino's N6) still answers 501. Add the buttons once approving a purchase works.
6. **Clean-up:** drop the stash "Anano A5 auth pages (superseded by I9b)" once Ilo's sign-in pages are confirmed (`git stash drop stash@{0}`); decide what the untracked `copy/` folder is; confirm the design fonts in `app/fonts/` may be shipped.

### Later, on the server (needs the live Vercel site)

7. **Get Vercel deploying again.** The live site stopped at about `06924fc`: Ilo's split-screen sign-in, Nino's emails and everything after are on `main` but not live. Ask the project owner to check Deployments (failed build or missing env var) and redeploy `main`.
8. **Set the email variables on Vercel:** the same three as in `.env`, plus `APP_URL=https://shemomeyida.vercel.app` so email links point to the live site.
9. **A1:** connect Claude Code to `https://shemomeyida.vercel.app/api/mcp` with a real secret and list the tools.
10. **A5:** test real Flitt card saving once `FLITT_MERCHANT_ID` and `FLITT_SECRET_KEY` are on Vercel. Flitt's callback can't reach localhost, so this one needs the server.

### Also

11. **A9:** slide design pass, after E4.
12. **Checkpoints:** X1 run-through, X2 (Sun 12:30), feature freeze X3 (Sun 15:00).

---

## P0: the demo fails without these

- [ ] **A1 · MCP server skeleton** · Needs: S1 ✅
  `app/api/mcp/route.ts` serving MCP over HTTP with one test tool. Identify the user by a per-user secret in the `Authorization: Bearer` header (never in the URL, issue #9).
  Demo agent: **Claude Code**. ✅ Works locally (`whoami` → `user-demo`).
  **Done when:** Claude Code connects to the deployed (Vercel) URL and lists the tool.
  ✅ Deployed: `https://shemomeyida.vercel.app/api/mcp` answers, and a request without a key gets 401.
  ⏳ Left: connect Claude Code to the deployed URL with a real secret and list the tools.

- [x] **A2 · Tools: `search_products`, `buy_now`** · Needs: A1, S3 ✅
  `search_products` calls the shop catalog. `buy_now` calls `decide()` and returns the decision and the Georgian message.
  Stub until then: the stub gateway and the three fixture products.
  **Done when:** from chat, "find AirPods and buy them" returns a decision.
  ✅ Claude Code: search → buy_now → "approved" (stub gateway). Real denials arrive with Ilo's I1, without changes here.

- [x] **A3 · Tools: `create_standing_order`, `list_standing_orders`, `cancel_standing_order`** · Needs: A1, U3
  `create_standing_order` saves the order as `pending_confirmation` and triggers the confirmation email (N5).
  Stub until then: write straight to the table, or to an in-memory list if U3 isn't ready.
  **Done when:** an order created in chat appears in the database as pending.
  ✅ Claude Code: create → pending_confirmation in Supabase → list → cancel, on U3's `lib/wallet` functions; refuses past/late deadlines and over-limit totals. Email waits for N5 (`TODO(N5)`).

- [x] **A4 · Agent instructions** · Needs: A2
  Tool descriptions and server instructions in Georgian and English: always search before buying, never invent prices, explain denials to the user.
  **Done when:** three test conversations in Georgian behave correctly.
  ✅ Claude Code, Georgian: AirPods → search, states 484.00 ₾, buys, confirms; Kindle → quotes 549.00 ₾, no buy; PS5 → not found, no buy.

- [ ] **A5 · Wallet: sign-in and setup screen** · Needs: S1 ✅, U3
  Sign-in; "save card" button that starts the provider flow (U2); mandate form (monthly limit, allowed shops, expiry) with a sign button.
  Stub until then: mock adapter that marks a fake card as saved.
  - [x] Save card: `/setup` shows the active card (masked) or a "ბარათის შენახვა" button that starts the adapter's card-save flow and returns to `/setup` with a success/error notice.
  - [x] Sign-in (Ilo, #27 and #30): wallet pages need sign-in and use the signed-in user (`requirePageUser`).
  - [x] Mandate form: monthly limit (GEL → tetri), allowed shops, expiry and a sign button, saved with U3's `createMandate`. The active mandate shows its limit, what's left this month, shops and expiry. Georgian errors for no card, bad limit, no shops and past expiry.
  - [ ] Real Flitt checkout: untested. Needs `FLITT_MERCHANT_ID`, `FLITT_SECRET_KEY` set on Vercel; the public `APP_URL` is now `https://shemomeyida.vercel.app`, so the callback can arrive. Only the mock path is tested.
  **Done when:** a new user can save a card and sign a mandate.

- [x] **A6 · Wallet: standing orders screen** · Needs: U3
  List with status; pause, resume and cancel buttons; confirm button for pending orders.
  Done: `app/(wallet)/orders/` — status-guarded server actions, verified in the browser against the DB, for the signed-in user.
  ✅ Follow-up after U3: the actions now use `transitionOrder(userId, id, action, "human")`. The action name is checked with U3's `transitionInput` zod enum. Pending orders get a cancel button ("უარყოფა"). `bad_transition`/`not_found` → `?error=stale`, anything else → `?error=db`.
  **Done when:** cancelling an order in the browser changes its status in the database.

- [x] **A7 · Wallet: live activity feed** · Needs: U4
  Home screen listing purchases, denials and approvals, newest first, updating without a refresh (poll every two seconds).
  **Done when:** a purchase appears within two seconds of happening.
  _Done: `app/(wallet)/page.tsx` + `components/activity-refresh.tsx`. Reads U4's `listActivity` (`lib/wallet/activity.ts`) server-side via `app/(wallet)/activity-data.ts`, including payment failures and user approvals/rejections. Polls every 1 s, because one render (feed + budget + orders) takes up to ~0.6 s in dev; test purchases showed up in 0.6–1.5 s. U4 shows only settled purchases (charged, denied, needs approval, failed, rejected), not in-flight ones._

## P1: these raise the score

- [x] **A8 · Visual polish and Georgian copy** · Needs: A5–A7
  Consistent layout, clear empty and error states, a "simulated shop" label on the shop pages.
  **Done when:** no raw error or English placeholder shows in the demo path.
  ✅ PR #18 plus the final pass: Georgian empty and error states on every wallet screen (feed, budget, orders sidebar, orders), an honest agent-connection line, a light 404 page, and the "simulated shop" label and error states on the shop admin.

- [ ] **A9 · Slide design pass** · Needs: E4
  **Done when:** the deck uses one template and includes the two architecture diagrams.

---

## Checkpoints

- [ ] **X1 · Saturday 18:30** · Chat creates an order → user confirms → price drops → watcher fires → gateway charges → email arrives and feed updates.
- [ ] **X2 · Sunday 12:30** · A trap is denied with the right reason; an over-limit purchase asks for approval; a cancelled order does not fire.
- [ ] **X3 · Sunday 15:00** · Feature freeze. Only bug fixes after this.
