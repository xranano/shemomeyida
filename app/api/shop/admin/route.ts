import { NextResponse } from "next/server";

// Nino (N3): change price, stock, delivery fee; then call the watcher tick.

export async function POST() {
  return NextResponse.json({ error: "not implemented" }, { status: 501 });
}
