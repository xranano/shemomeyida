import { NextResponse } from "next/server";
import { getShopItem, listShopItems } from "@/lib/shop/catalog";

export const dynamic = "force-dynamic";

// Nino (N2): data for the shop's own pages, which poll it to show price changes
// live. Like /api/shop/products, plus regular_price (the price before a drop).
// Agents and the gateway use /api/shop/products, which follows the contract.
//   GET /api/shop/catalog          all visible items
//   GET /api/shop/catalog?id=...   one item, or 404
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  if (id) {
    const item = await getShopItem(id);
    if (!item) return NextResponse.json({ error: "product not found" }, { status: 404 });
    return NextResponse.json(item);
  }
  return NextResponse.json(await listShopItems());
}
