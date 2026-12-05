// U2 "Done when": charge the saved Flitt card server-side, with nobody at the browser.
// Usage: npx tsx --env-file=.env scripts/flitt-charge-test.ts [userId]   (default: user-demo)
// Charges 1.00 ₾ on the Flitt test merchant. Exits 0 only if the charge is approved.

import { flittAdapter } from "@/lib/payments/flitt";
import { getActiveCardToken } from "@/lib/wallet/cards";

async function main(): Promise<number> {
  const userId = process.argv[2] ?? "user-demo";
  const card = await getActiveCardToken(userId);
  if (!card) {
    console.error(`no active card for ${userId}; save one with PAYMENT_PROVIDER=flitt first`);
    return 1;
  }
  if (card.provider !== "flitt") {
    console.error(`the active card for ${userId} is a ${card.provider} card, not flitt`);
    return 1;
  }

  const purchaseId = `test_${Date.now()}`;
  const result = await flittAdapter.charge(card.token, 100, purchaseId);
  console.log(JSON.stringify({ purchase_id: purchaseId, card_id: card.cardId, ...result }, null, 2));
  return result.ok ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : "unexpected error");
    process.exit(1);
  },
);
