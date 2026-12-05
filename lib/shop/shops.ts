// Nino: display names for the simulated shops. The ids (shop-a, shop-b) stay as
// they are: the mandate's allowed_shops and the products table refer to them.

export interface ShopInfo {
  id: string;
  name_ka: string;
  name_en: string;
}

export const SHOPS: ShopInfo[] = [
  { id: "shop-a", name_ka: "ელექტრონიკა", name_en: "Electronics" },
  { id: "shop-b", name_ka: "სახალისო ნივთები", name_en: "Fun Things" },
];

/** Georgian display name for a shop id; falls back to the id itself. */
export function shopName(shopId: string): string {
  return SHOPS.find((s) => s.id === shopId)?.name_ka ?? shopId;
}
