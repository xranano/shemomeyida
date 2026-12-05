import { NextResponse } from "next/server";
import { z } from "zod";
import { listOrders, recordOrder } from "@/lib/shop/catalog";

export const dynamic = "force-dynamic";

const OrderBody = z.object({
  product_id: z.string().min(1),
  purchase_id: z.string().min(1),
});

// Nino (N1): the gateway places the shop order after a successful charge.
//   POST { product_id, purchase_id }
//   201 new order; 200 the same purchase_id was already ordered (no new order)
//   400 bad body; 404 unknown product; 409 out of stock
export async function POST(request: Request) {
  const parsed = OrderBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "body must be { product_id, purchase_id }" }, { status: 400 });
  }

  const result = await recordOrder(parsed.data.product_id, parsed.data.purchase_id);
  if (!result.ok) {
    const status = result.error === "unknown_product" ? 404 : 409;
    return NextResponse.json({ error: result.error }, { status });
  }
  return NextResponse.json(
    { order_id: result.order.id, duplicate: result.duplicate, order: result.order },
    { status: result.duplicate ? 200 : 201 },
  );
}

// Orders received, newest first (for the admin page).
export async function GET() {
  return NextResponse.json(await listOrders());
}
