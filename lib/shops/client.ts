import { z } from "zod";
import type { Product } from "@/lib/contracts";
import { findShop, listShops, type ShopEntry } from "./registry";

// The wallet's side of the shop boundary. Everything a shop returns is untrusted:
// each product is checked against the contract shape and bad rows are dropped.

const TIMEOUT_MS = 5000;

const ProductSchema = z.object({
  id: z.string().min(1),
  shop_id: z.string().min(1),
  name: z.string(),
  model: z.string(),
  condition: z.enum(["new", "refurbished", "used"]),
  price: z.number().int().nonnegative(),
  delivery_fee: z.number().int().nonnegative(),
  currency: z.literal("GEL"),
  in_stock: z.boolean(),
  description: z.string(),
});

/** A shop could not be reached or answered with an error. */
export class ShopUnavailableError extends Error {
  constructor(public readonly shopId: string, detail: string) {
    super(`shop ${shopId} unavailable: ${detail}`);
  }
}

async function getJson(shop: ShopEntry, path: string): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(`${shop.baseUrl}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
    });
  } catch (err) {
    throw new ShopUnavailableError(shop.id, err instanceof Error ? err.message : String(err));
  }
  if (res.status >= 500) throw new ShopUnavailableError(shop.id, `HTTP ${res.status}`);
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}

function validProducts(shop: ShopEntry, body: unknown): Product[] {
  if (!Array.isArray(body)) throw new ShopUnavailableError(shop.id, "catalog is not a list");
  const products: Product[] = [];
  for (const row of body) {
    const parsed = ProductSchema.safeParse(row);
    // Keep only rows that belong to this shop; a shop cannot speak for another one.
    if (parsed.success && parsed.data.shop_id === shop.id) products.push(parsed.data);
    else console.warn(`[shops] dropped an invalid catalog row from ${shop.id}`);
  }
  return products;
}

/**
 * Search one shop, or every known shop when shopId is omitted.
 * A shop that is down is skipped when searching all shops; it throws when searched alone.
 */
export async function searchProducts(query: string, shopId?: string): Promise<Product[]> {
  const shops = shopId ? [findShop(shopId)].filter((s): s is ShopEntry => !!s) : listShops();
  if (shopId && shops.length === 0) return [];

  const results = await Promise.allSettled(
    shops.map(async (shop) => {
      const params = new URLSearchParams({ query, shop_id: shop.id });
      const { status, body } = await getJson(shop, `/products?${params}`);
      if (status !== 200) throw new ShopUnavailableError(shop.id, `HTTP ${status}`);
      return validProducts(shop, body);
    }),
  );

  const failures = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failures.length === results.length && failures.length > 0) throw failures[0].reason;
  return results.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
}

/** One product as the shop sees it now, or null if the shop does not have it. */
export async function getProduct(shopId: string, productId: string): Promise<Product | null> {
  const shop = findShop(shopId);
  if (!shop) return null;
  const { status, body } = await getJson(shop, `/products?${new URLSearchParams({ id: productId })}`);
  // The shop's own "not found" is a JSON body. A 404 without one (an HTML page) means the
  // address is wrong or the shop is broken: unavailable, not a missing product.
  if (status === 404) {
    if (body === null) throw new ShopUnavailableError(shop.id, "HTTP 404 without a JSON body");
    return null;
  }
  if (status !== 200) throw new ShopUnavailableError(shop.id, `HTTP ${status}`);
  const parsed = ProductSchema.safeParse(body);
  // `?id=` looks up by product id only, so a product from another shop counts as not found.
  if (!parsed.success || parsed.data.shop_id !== shop.id || parsed.data.id !== productId) return null;
  return parsed.data;
}
