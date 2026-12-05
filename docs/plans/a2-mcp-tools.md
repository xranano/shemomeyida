# A2 plan: `search_products` and `buy_now`

Owner: Anano · Priority: P0 · Needs: A1 ✅, S3 ✅, **Nino's PR #11 merged** · Branch: `a2-mcp-tools`

> **Build after PR #11 (N1) merges.** The shop client uses N1's `?shop_id=` and `?id=`. On the
> old route those are ignored, and `?id=` would return the whole list instead of one product.

**Done when:** in Claude Code (the demo agent), *"find AirPods and buy them"* makes the
agent call `search_products`, then `buy_now`, and report the gateway's decision.

## Principles

- **The model proposes, code decides.** `buy_now` only *asks* the gateway. It never charges,
  never touches card data, and never decides whether a purchase is allowed.
- **The user comes from the A1 secret**, never from tool input. No tool accepts a `user_id`.
- **Shops are outside the wallet.** The wallet reaches shops only over HTTP through a shop
  client, even though the mock shop lives in the same app. A real shop later is one more entry
  in the shop list.
- **Shop text is untrusted.** Product descriptions can carry injected instructions. They are
  screened by the firewall and labelled before the agent sees them.

## Flow

```text
Chat: "იპოვე AirPods და იყიდე"
  → search_products({ query: "AirPods" })
      → shop client → GET {shop}/products?query=AirPods → validate → screen descriptions
      ← [{ shop_id, product_id, name, model, condition, price, delivery_fee, total, in_stock, … }]
  → buy_now({ shop_id: "shop-a", product_id: "airpods-4", expected_total: 48400 })
      → PurchaseRequest { user_id: <from secret>, source: "chat", standing_order_id: null, … }
      → gateway
      ← { decision, reason, message_ka, purchase_id, charged_total }
Chat: "ვიყიდე AirPods 4, 484.00 ₾"  /  or explains the denial
```

## Files

| File | Change |
| --- | --- |
| `lib/shops/registry.ts` | **New.** Known shops: `{ id, name, baseUrl }`. Today `shop-a` and `shop-b`, both at `${base}/api/shop`. `base` = `APP_URL`, else `https://${VERCEL_URL}`, else `http://localhost:3000` |
| `lib/shops/client.ts` | **New.** `searchProducts(query, shopId?)` → `GET {shop}/products?query=…&shop_id=…`, and `getProduct(shopId, productId)` → `GET {shop}/products?id=…` (404 = not found). Both params come from Nino's N1 (PR #11). `getProduct` must check that the returned `shop_id` equals the requested one, because `?id=` looks up by product id only; a mismatch counts as not found. Validates each product against a zod schema of `Product`; drops invalid rows; 5 s timeout |
| `lib/mcp/tools.ts` | Register `search_products` and `buy_now`. Keep `whoami` as a health check |
| `lib/mcp/server.ts` | Short line in the instructions about the two tools (full rules are A4) |

No change to Nino's or Ilo's files.

## Tool: `search_products`

- **Input:** `query` (string, 1–100 chars), `shop_id` (optional, one of the known shop ids).
- **Does:** shop client search across all shops (or one) → up to 10 results.
- **Returns** (`structuredContent` + the same as JSON text):
  - `shop_id`, `product_id`, `name`, `model`, `condition`, `in_stock`
  - `price`, `delivery_fee`, `total` — integer tetri; `total` = price + delivery
  - `total_gel` — formatted, e.g. `"484.00 ₾"`, so the agent never does money maths
  - `description_untrusted` — shop's text, cut to 300 chars
  - `flagged` — `true` if the firewall's `screen()` matched the description
- **Annotations:** `readOnlyHint: true`.
- **Empty result:** a normal answer with `products: []`, not an error.

## Tool: `buy_now`

- **Input:** `shop_id`, `product_id`, `expected_total` (integer tetri, what the agent saw in search).
- **Does:** builds the `PurchaseRequest` (user from the secret, `source: "chat"`,
  `standing_order_id: null`, `claimed_total: expected_total`) and sends it to the gateway.
- **Returns:** `decision`, `reason`, `message_ka`, `purchase_id`, `charged_total`, `charged_total_gel`.
- **A denial is a normal result**, not a tool error, so the agent can explain it.
  `isError: true` only when something broke (shop or gateway unreachable).
- **Annotations:** `destructiveHint: true`, `idempotentHint: false` — clients ask the user before calling.
- **Until Ilo's gateway is ready:** the stub approves everything, so every buy says "approved".

## Errors

| Case | Tool result |
| --- | --- |
| Shop unreachable / timeout | `isError: true`, "მაღაზია ვერ მოიძებნა / Shop unavailable, try again" |
| Unknown `shop_id` | Rejected by input validation (enum) |
| Unknown `product_id` | Passed to the gateway, which denies with `wrong_product` (keeps one source of truth) |
| Shop returns malformed data | Bad rows dropped; logged on the server |

## Open questions to settle with Ilo before merging

1. **Which gateway function does `buy_now` call?** Task A2 says `decide()`, but `decide()` only
   decides; I2 adds charging and placing the shop order in the purchase route. Proposal: Ilo
   exposes `processPurchase(req)` in `lib/gateway` (decide → charge → order → audit) that both the
   route and `buy_now` call. Until then `buy_now` calls `decide()`.
2. **Price check through the shop client.** The gateway should get the real price with
   `getProduct()` from `lib/shops/client.ts`, so "ignore the agent's price, ask the shop"
   crosses the same boundary.
3. **Double buys on retry.** If the chat retries `buy_now`, it creates a second purchase. Option
   for I2: reject a second identical request from the same user within ~60 s.

4. **Shared state on Vercel (also for Nino and Ujera).** Nino's N1 catalog keeps prices in
   server memory until the database lands (U1). On Vercel, the price editor and the MCP tool can
   run on different instances and see different prices. Fine locally; on Vercel the catalog must
   be in Supabase before the X1 run-through.

## Testing

Manual, in Claude Code (`/mcp` → Reconnect after adding the tools):

- [ ] "find AirPods" → calls `search_products`, shows price with delivery in ₾
- [ ] "what headphones do you have at shop-a?" → passes `shop_id`
- [ ] "buy the AirPods 4" → calls `buy_now` with the right ids and total; reports "approved"
- [ ] "find AirPods and buy them" → search first, then buy (the A2 done-when)
- [ ] "buy product xyz-123" → gateway result or a clear error, no crash
- [ ] With `npm run dev` stopped → clear "unavailable" message, not a stack trace
- [ ] Ask in Georgian → tool calls still work (wording quality is A4)

Plus `npm run typecheck`, `npm run lint`, `npm run build`.

## Tell the team

- **Nino:** the MCP tools read the catalog over HTTP from `/api/shop/products`; keep the
  response in the contract format. Nothing in your code changes.
- **Ilo:** open questions 1–3.

## Estimate

About 1.5 hours: shop client 30 min, two tools 40 min, testing 20 min.
