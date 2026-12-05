import type { Product, Tetri } from "@/lib/contracts";
import { FIXTURE_PRODUCTS } from "@/lib/fixtures";

// Nino (N1): the shop's catalog and orders. Every shop route and page goes through
// this file. For now the data lives in server memory, seeded from the fixtures;
// when Ujera's tables exist (U1, PR #10), only this file switches to Supabase.
// Shapes follow those tables: `products` (+ visible) and `shop_orders`.
//
// Memory is per server process: changes survive file saves in `npm run dev`
// but are lost on restart, and are not shared between Vercel instances.

/** A catalog row: the contract Product plus the shop-only `visible` flag (trap switches, N7). */
export interface ShopProduct extends Product {
  visible: boolean;
}

/** Matches the `shop_orders` table. total = price + delivery fee at order time. */
export interface ShopOrder {
  id: string;
  shop_id: string;
  product_id: string;
  purchase_id: string;
  total: Tetri;
  created_at: string;
}

export type ProductChanges = Partial<Pick<ShopProduct, "price" | "delivery_fee" | "in_stock" | "visible">>;

interface Store {
  products: Map<string, ShopProduct>;
  orders: ShopOrder[];
}

// Kept on globalThis so hot reload in development does not reset the catalog.
const globalStore = globalThis as unknown as { __shopCatalog?: Store };

function freshStore(): Store {
  return {
    products: new Map(FIXTURE_PRODUCTS.map((p) => [p.id, { ...p, visible: true }])),
    orders: [],
  };
}

function store(): Store {
  globalStore.__shopCatalog ??= freshStore();
  return globalStore.__shopCatalog;
}

/** Strips shop-only fields so public responses match the contract exactly. */
function toProduct(p: ShopProduct): Product {
  const { visible, ...product } = p;
  void visible;
  return product;
}

export interface ProductFilter {
  query?: string;
  shop_id?: string;
}

function matches(p: ShopProduct, filter: ProductFilter): boolean {
  const query = filter.query?.trim().toLowerCase() ?? "";
  if (filter.shop_id && p.shop_id !== filter.shop_id) return false;
  return (
    !query ||
    p.name.toLowerCase().includes(query) ||
    p.model.toLowerCase().includes(query) ||
    p.id.toLowerCase().includes(query)
  );
}

/** Visible products matching the search text (name, model or id) and shop. Empty filter returns all visible. */
export async function listProducts(filter: ProductFilter = {}): Promise<Product[]> {
  return [...store().products.values()]
    .filter((p) => p.visible && matches(p, filter))
    .map(toProduct);
}

/** One visible product, or null if unknown or hidden. */
export async function getProduct(id: string): Promise<Product | null> {
  const product = store().products.get(id);
  return product?.visible ? toProduct(product) : null;
}

/** Every product including hidden ones, with the visible flag. Admin (N3, N7) only. */
export async function listAllProducts(): Promise<ShopProduct[]> {
  return [...store().products.values()].map((p) => ({ ...p }));
}

/** Changes price, delivery fee, stock or visibility. Returns the updated row, or null if unknown. */
export async function updateProduct(id: string, changes: ProductChanges): Promise<ShopProduct | null> {
  const product = store().products.get(id);
  if (!product) return null;
  Object.assign(product, changes);
  return { ...product };
}

export type RecordOrderResult =
  | { ok: true; order: ShopOrder; duplicate: boolean }
  | { ok: false; error: "unknown_product" | "out_of_stock" };

/**
 * Records a shop order for a purchase. The same purchase_id never creates two
 * orders: a repeat returns the first order with duplicate = true.
 * Hidden products count as unknown.
 */
export async function recordOrder(productId: string, purchaseId: string): Promise<RecordOrderResult> {
  const s = store();
  const existing = s.orders.find((o) => o.purchase_id === purchaseId);
  if (existing) return { ok: true, order: { ...existing }, duplicate: true };

  const product = s.products.get(productId);
  if (!product?.visible) return { ok: false, error: "unknown_product" };
  if (!product.in_stock) return { ok: false, error: "out_of_stock" };

  const order: ShopOrder = {
    id: crypto.randomUUID(),
    shop_id: product.shop_id,
    product_id: product.id,
    purchase_id: purchaseId,
    total: product.price + product.delivery_fee,
    created_at: new Date().toISOString(),
  };
  s.orders.push(order);
  return { ok: true, order: { ...order }, duplicate: false };
}

/** Orders received, newest first. */
export async function listOrders(): Promise<ShopOrder[]> {
  return [...store().orders].reverse().map((o) => ({ ...o }));
}

/** Restores the fixture catalog and clears orders (for rehearsals). Supabase: reset_demo(). */
export async function resetCatalog(): Promise<void> {
  globalStore.__shopCatalog = freshStore();
}
