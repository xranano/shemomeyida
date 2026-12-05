import { NextResponse } from "next/server";

// Nino (N6): verify a signed token once, then confirm / approve / reject.

export async function GET() {
  return NextResponse.json({ error: "not implemented" }, { status: 501 });
}
