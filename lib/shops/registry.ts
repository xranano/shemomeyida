// Shops the wallet knows. The wallet reaches a shop only over HTTP at its baseUrl,
// as it would a real shop. Our mock shops happen to live in this app (decisions 8, 9),
// so a real shop later is one more entry here.

export interface ShopEntry {
  id: string;
  name: string;
  /** Base of the shop's API; the catalog is at `${baseUrl}/products`. */
  baseUrl: string;
}

/**
 * Where this app is reachable from the server itself.
 * APP_URL first (set it in every environment), then Vercel's production domain,
 * then local dev.
 */
export function appBaseUrl(): string {
  const fromEnv = process.env.APP_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

export const SHOP_IDS = ["shop-a", "shop-b"] as const;
export type ShopId = (typeof SHOP_IDS)[number];

export function listShops(): ShopEntry[] {
  const mock = `${appBaseUrl()}/api/shop`;
  return [
    { id: "shop-a", name: "Shop A", baseUrl: mock },
    { id: "shop-b", name: "Shop B", baseUrl: mock },
  ];
}

export function findShop(id: string): ShopEntry | undefined {
  return listShops().find((shop) => shop.id === id);
}
