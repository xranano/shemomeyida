import { NextResponse } from "next/server";
import type { PurchaseRequest } from "@/lib/contracts";
import { decide } from "@/lib/gateway";

// Ilo (I2): on approval create the purchase row, charge, place the shop order.
export async function POST(request: Request) {
  const body = (await request.json()) as PurchaseRequest;
  const result = await decide(body);
  return NextResponse.json(result);
}
