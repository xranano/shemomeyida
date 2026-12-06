import type { Product, Tetri } from "@/lib/contracts";
import { db } from "@/lib/db";
import { SHOP_PRODUCTS } from "./products-data";

// Nino (N1): the shop's catalog and orders. Every shop route and page goes through
// this file.
//
// With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, data lives in the
// `products`, `seed_products` and `shop_orders` tables (U1). Without them it
// lives in server memory, seeded from products-data.ts: changes survive file saves
// in `npm run dev` but are lost on restart and are not shared between Vercel
// instances.

/** A catalog row: the contract Product plus the shop-only `visible` flag (trap switches, N7). */
export interface ShopProduct extends Product {
  visible: boolean;
}

/** A visible product plus when it last changed (watcher, N4). */
export interface WatchProduct extends Product {
  /** ISO time of the last change (products.updated_at). Undefined in memory until edited. */
  changed_at?: string;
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

export interface ProductFilter {
  query?: string;
  shop_id?: string;
}

export type RecordOrderResult =
  | { ok: true; order: ShopOrder; duplicate: boolean }
  | { ok: false; error: "unknown_product" | "out_of_stock" };

const PRODUCT_COLUMNS =
  "id, shop_id, name, model, condition, price, delivery_fee, currency, in_stock, description, visible";
const ORDER_COLUMNS = "id, shop_id, product_id, purchase_id, total, created_at";

function usingDatabase(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

function fail(what: string, error: { message: string }): never {
  throw new Error(`${what}: ${error.message}`);
}

/** Strips shop-only fields so public responses match the contract exactly. */
function toProduct(p: ShopProduct): Product {
  const { visible, ...product } = p;
  void visible;
  return product;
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

// ---------------------------------------------------------------- in memory

interface Store {
  products: Map<string, ShopProduct & { changed_at?: string }>;
  orders: ShopOrder[];
}

// Kept on globalThis so hot reload in development does not reset the catalog.
const globalStore = globalThis as unknown as { __shopCatalog?: Store };

function freshStore(): Store {
  return {
    products: new Map(SHOP_PRODUCTS.map((p) => [p.id, { ...p, visible: true }])),
    orders: [],
  };
}

function store(): Store {
  globalStore.__shopCatalog ??= freshStore();
  return globalStore.__shopCatalog;
}

// ------------------------------------------------------------- shared reads

/** A copy of a memory row without the watcher-only change time. */
function withoutChangeTime({ changed_at, ...p }: ShopProduct & { changed_at?: string }): ShopProduct {
  void changed_at;
  return p;
}

/** Every row, including hidden ones, sorted by shop then name. */
async function allRows(): Promise<ShopProduct[]> {
  if (!usingDatabase()) return [...store().products.values()].map(withoutChangeTime);
  const { data, error } = await db()
    .from("products")
    .select(PRODUCT_COLUMNS)
    .order("shop_id")
    .order("name");
  if (error) fail("products", error);
  return data as ShopProduct[];
}

async function oneRow(id: string): Promise<ShopProduct | null> {
  if (!usingDatabase()) {
    const p = store().products.get(id);
    return p ? withoutChangeTime(p) : null;
  }
  const { data, error } = await db().from("products").select(PRODUCT_COLUMNS).eq("id", id).maybeSingle();
  if (error) fail("products", error);
  return data as ShopProduct | null;
}

// ------------------------------------------------------------------ public

/** Visible products matching the search text (name, model or id) and shop. Empty filter returns all visible. */
export async function listProducts(filter: ProductFilter = {}): Promise<Product[]> {
  return (await allRows()).filter((p) => p.visible && matches(p, filter)).map(toProduct);
}

/** One visible product, or null if unknown or hidden. */
export async function getProduct(id: string): Promise<Product | null> {
  const product = await oneRow(id);
  return product?.visible ? toProduct(product) : null;
}

/** Visible products with the time each one last changed, for the watcher (N4). */
export async function listWatchProducts(): Promise<WatchProduct[]> {
  if (!usingDatabase()) {
    return [...store().products.values()].filter((p) => p.visible).map(({ visible, ...p }) => (void visible, { ...p }));
  }
  const { data, error } = await db().from("products").select(`${PRODUCT_COLUMNS}, updated_at`).eq("visible", true);
  if (error) fail("products", error);
  return (data ?? []).map(({ visible, updated_at, ...p }) => (void visible, { ...(p as Product), changed_at: updated_at as string }));
}

/** Every product including hidden ones, with the visible flag. Admin (N3, N7) only. */
export async function listAllProducts(): Promise<ShopProduct[]> {
  return allRows();
}

/** Changes price, delivery fee, stock or visibility. Returns the updated row, or null if unknown. */
export async function updateProduct(id: string, changes: ProductChanges): Promise<ShopProduct | null> {
  if (!usingDatabase()) {
    const product = store().products.get(id);
    if (!product) return null;
    Object.assign(product, changes, { changed_at: new Date().toISOString() });
    return withoutChangeTime(product);
  }
  const { data, error } = await db()
    .from("products")
    .update(changes)
    .eq("id", id)
    .select(PRODUCT_COLUMNS)
    .maybeSingle();
  if (error) fail("products", error);
  return data as ShopProduct | null;
}

/**
 * Records a shop order for a purchase. The same purchase_id never creates two
 * orders: a repeat returns the first order with duplicate = true.
 * Hidden products count as unknown.
 */
export async function recordOrder(productId: string, purchaseId: string): Promise<RecordOrderResult> {
  const existing = await findOrder(purchaseId);
  if (existing) return { ok: true, order: existing, duplicate: true };

  const product = await oneRow(productId);
  if (!product?.visible) return { ok: false, error: "unknown_product" };
  if (!product.in_stock) return { ok: false, error: "out_of_stock" };

  const fields = {
    shop_id: product.shop_id,
    product_id: product.id,
    purchase_id: purchaseId,
    total: product.price + product.delivery_fee,
  };

  if (!usingDatabase()) {
    const order: ShopOrder = { id: crypto.randomUUID(), ...fields, created_at: new Date().toISOString() };
    store().orders.push(order);
    return { ok: true, order: { ...order }, duplicate: false };
  }

  const { data, error } = await db().from("shop_orders").insert(fields).select(ORDER_COLUMNS).single();
  if (error?.code === "23505") {
    // Another request inserted the same purchase_id a moment ago.
    const raced = await findOrder(purchaseId);
    if (raced) return { ok: true, order: raced, duplicate: true };
  }
  if (error) fail("shop_orders", error);
  return { ok: true, order: data as ShopOrder, duplicate: false };
}

async function findOrder(purchaseId: string): Promise<ShopOrder | null> {
  if (!usingDatabase()) {
    const o = store().orders.find((x) => x.purchase_id === purchaseId);
    return o ? { ...o } : null;
  }
  const { data, error } = await db()
    .from("shop_orders")
    .select(ORDER_COLUMNS)
    .eq("purchase_id", purchaseId)
    .maybeSingle();
  if (error) fail("shop_orders", error);
  return data as ShopOrder | null;
}

/** Orders received, newest first. */
export async function listOrders(): Promise<ShopOrder[]> {
  if (!usingDatabase()) return [...store().orders].reverse().map((o) => ({ ...o }));
  const { data, error } = await db()
    .from("shop_orders")
    .select(ORDER_COLUMNS)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) fail("shop_orders", error);
  return data as ShopOrder[];
}

/**
 * Restores prices, stock and visibility from the template catalog.
 * Memory: products-data.ts, and orders are cleared.
 * Database: products are copied back from seed_products; shop_orders are kept,
 * because they belong to purchases (a full demo reset is reset_demo(), U6).
 */
export async function resetCatalog(): Promise<void> {
  if (!usingDatabase()) {
    globalStore.__shopCatalog = freshStore();
    return;
  }
  // Visibility comes from the seed too, like reset_demo(): trap listings (I6) stay hidden until N7 turns them on.
  const { data: seed, error } = await db().from("seed_products").select(PRODUCT_COLUMNS);
  if (error) fail("seed_products", error);
  const seedRows = (seed ?? []) as ShopProduct[];

  const ids = seedRows.map((r) => r.id);
  const del = db().from("products").delete();
  const { error: delError } = await (ids.length
    ? del.not("id", "in", `(${ids.map((id) => `"${id}"`).join(",")})`)
    : del.neq("id", ""));
  if (delError) fail("products", delError);

  if (seedRows.length) {
    const { error: upsertError } = await db().from("products").upsert(seedRows);
    if (upsertError) fail("products", upsertError);
  }
}

// ------------------------------------------------------- shop pages (N2)

/** What the shop pages show: a visible product plus its regular price. */
export interface ShopItem extends Product {
  /** The template price (seed_products, or products-data.ts in memory). Higher than price = on sale. */
  regular_price: Tetri;
}

/** Regular prices by product id, from the template catalog. */
async function regularPrices(): Promise<Map<string, Tetri>> {
  if (!usingDatabase()) return new Map(SHOP_PRODUCTS.map((p) => [p.id, p.price]));
  const { data, error } = await db().from("seed_products").select("id, price");
  if (error) fail("seed_products", error);
  return new Map((data ?? []).map((r) => [r.id as string, r.price as Tetri]));
}

function withRegular(p: Product, regular: Map<string, Tetri>): ShopItem {
  return { ...p, regular_price: regular.get(p.id) ?? p.price };
}

/** Visible products for the shop pages, each with its regular price. */
export async function listShopItems(filter: ProductFilter = {}): Promise<ShopItem[]> {
  const [products, regular] = await Promise.all([listProducts(filter), regularPrices()]);
  return products.map((p) => withRegular(p, regular));
}

/** One visible product for its page, or null if unknown or hidden. */
export async function getShopItem(id: string): Promise<ShopItem | null> {
  const [product, regular] = await Promise.all([getProduct(id), regularPrices()]);
  return product ? withRegular(product, regular) : null;
}
