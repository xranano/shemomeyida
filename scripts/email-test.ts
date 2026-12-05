// Nino (N5): send one of each purchase email to an address, to check them in a real inbox.
// Run: npm run email:test -- you@example.com
// Without GMAIL_USER / GMAIL_APP_PASSWORD it only writes .html files (dry run).
import { emailConfigured, sendEmail } from "@/lib/email/send";
import { approvalNeeded, purchaseDenied, purchaseMade } from "@/lib/email/templates";

const to = process.argv[2];
if (!to || !to.includes("@")) {
  console.error("usage: npm run email:test -- you@example.com");
  process.exit(1);
}

const base = process.env.APP_URL ?? "http://localhost:3000";

const messages = [
  purchaseMade({
    product_name: "Apple AirPods 4",
    shop_name: "ელექტრონიკა",
    total: 43400,
    order_description: "იყიდე ახალი AirPods 4, თუ მიწოდებით 450 ლარი ან ნაკლები ღირს",
    at: new Date().toISOString(),
  }),
  purchaseDenied({
    product_name: "Apple AirPods 4 (აღდგენილი)",
    shop_name: "ელექტრონიკა",
    total: 29900,
    reason: "wrong_product",
  }),
  approvalNeeded({
    product_name: "Apple AirPods 4",
    shop_name: "ელექტრონიკა",
    total: 47000,
    reason: "over_limit",
    approve_url: `${base}/api/email/action?token=approve-sample`,
    reject_url: `${base}/api/email/action?token=reject-sample`,
  }),
];

(async () => {
  console.log(emailConfigured() ? `sending 3 emails to ${to} via Gmail` : "Gmail not set: dry run");
  for (const m of messages) {
    const r = await sendEmail(to, m);
    console.log(m.kind.padEnd(20), r.ok ? (r.mode === "gmail" ? "sent" : `saved ${r.file}`) : `FAILED ${r.error}`);
  }
})();
