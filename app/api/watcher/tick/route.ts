import { NextResponse } from "next/server";
import { tick } from "@/lib/watcher";

export const dynamic = "force-dynamic";

// Nino (N4): called by the shop on price change and by scripts/watcher.ts.
//   POST -> { checked, fired, results: [{ order_id, product_id, total, decision, reason }] }
export async function POST() {
  try {
    return NextResponse.json(await tick());
  } catch (error) {
    const message = error instanceof Error ? error.message : "watcher failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
