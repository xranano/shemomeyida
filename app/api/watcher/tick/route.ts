import { NextResponse } from "next/server";
import { tick } from "@/lib/watcher";

// Nino (N4): called by the shop on price change and by scripts/watcher.ts.
export async function POST() {
  return NextResponse.json(await tick());
}
