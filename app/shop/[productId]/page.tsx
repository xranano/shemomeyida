import { notFound } from "next/navigation";
import { getShopItem } from "@/lib/shop/catalog";
import { ProductDetail } from "../shop-ui";

export const dynamic = "force-dynamic";

// Nino (N2): one product. Hidden or unknown products are a 404.
export default async function ProductPage({ params }: { params: Promise<{ productId: string }> }) {
  const { productId } = await params;
  const item = await getShopItem(productId);
  if (!item) notFound();
  return <ProductDetail initialItem={item} />;
}
