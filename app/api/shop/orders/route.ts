import { NextResponse } from "next/server";

// Nino (N1): record a shop order { product_id, purchase_id }.

export async function POST() {
  return NextResponse.json({ error: "not implemented" }, { status: 501 });
}
