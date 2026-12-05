import { NextResponse } from "next/server";

// Ujera (U2): payment provider callback; stores the card token.

export async function GET() {
  return NextResponse.json({ error: "not implemented" }, { status: 501 });
}

export async function POST() {
  return NextResponse.json({ error: "not implemented" }, { status: 501 });
}
