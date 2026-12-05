import { NextResponse } from "next/server";
import { getProduct, listProducts } from "@/lib/shop/catalog";

export const dynamic = "force-dynamic";

// Nino (N1): the shop catalog, in the contract's Product format.
//   GET /api/shop/products?query=airpods   search by name, model or id
//   GET /api/shop/products?shop_id=shop-a  only one shop (combines with query)
//   GET /api/shop/products?id=airpods-4    one product, or 404
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;

  const id = params.get("id");
  if (id) {
    const product = await getProduct(id);
    if (!product) return NextResponse.json({ error: "product not found" }, { status: 404 });
    return NextResponse.json(product);
  }

  const products = await listProducts({
    query: params.get("query") ?? undefined,
    shop_id: params.get("shop_id") ?? undefined,
  });
  return NextResponse.json(products);
}
