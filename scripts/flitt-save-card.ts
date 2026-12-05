// U2 manual step: print a Flitt hosted-page link that saves a test card for a user.
// Usage: npx tsx --env-file=.env scripts/flitt-save-card.ts [userId]   (default: user-demo)
// Open the link and pay 1.00 ₾ (returned to the card) with a published Flitt test card.
// The token reaches POST /api/payments/callback (server callback, and the browser return).

import { flittAdapter } from "@/lib/payments/flitt";

const userId = process.argv[2] ?? "user-demo";
flittAdapter.startCardSave(userId).then(
  ({ redirectUrl }) => console.log(redirectUrl),
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : "unexpected error");
    process.exit(1);
  },
);
