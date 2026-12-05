import { listShopItems } from "@/lib/shop/catalog";
import { Catalog } from "./shop-ui";

export const dynamic = "force-dynamic";

// Nino (N2): the catalog. Prices update live; drops show the old price crossed out.
export default async function ShopPage() {
  return <Catalog initialItems={await listShopItems()} />;
}
