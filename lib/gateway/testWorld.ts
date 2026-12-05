import type { Mandate, PurchaseRequest } from "@/lib/contracts";
import type { CatalogProduct, GatewayReaders, StandingOrderState } from "./readers";

// Shared test data for gateway tests: one user, one mandate, one product, one standing order.
// Override any field per test. Not imported by production code.

export const FUTURE = "2999-01-01T00:00:00Z";
export const PAST = "2000-01-01T00:00:00Z";

export function aMandate(overrides: Partial<Mandate> = {}): Mandate {
  return {
    id: "mandate-1",
    user_id: "user-1",
    monthly_limit: 100_000,
    allowed_shops: ["shop-a"],
    expires_at: FUTURE,
    status: "active",
    ...overrides,
  };
}

export function aProduct(overrides: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: "airpods-4",
    shop_id: "shop-a",
    name: "AirPods 4",
    model: "AirPods 4",
    condition: "new",
    price: 43_900,
    delivery_fee: 500,
    currency: "GEL",
    in_stock: true,
    description: "Apple wireless earbuds.",
    visible: true,
    ...overrides,
  };
}

export function anOrder(overrides: Partial<StandingOrderState> = {}): StandingOrderState {
  return {
    id: "order-1",
    user_id: "user-1",
    mandate_id: "mandate-1",
    description: "buy AirPods 4 under 450 GEL",
    model: "AirPods 4",
    condition: "new",
    max_total: 45_000,
    deadline: FUTURE,
    max_purchases: 1,
    purchases_made: 0,
    status: "active",
    ...overrides,
  };
}

export function chatRequest(overrides: Partial<PurchaseRequest> = {}): PurchaseRequest {
  return {
    user_id: "user-1",
    source: "chat",
    standing_order_id: null,
    shop_id: "shop-a",
    product_id: "airpods-4",
    claimed_total: 44_400,
    ...overrides,
  };
}

export function orderRequest(overrides: Partial<PurchaseRequest> = {}): PurchaseRequest {
  return chatRequest({ source: "standing_order", standing_order_id: "order-1", ...overrides });
}

/** In-memory readers: the world as the gateway would load it from the database. */
export function world(
  data: {
    mandate?: Mandate | null;
    products?: CatalogProduct[];
    orders?: StandingOrderState[];
    spent?: number;
  } = {},
): GatewayReaders {
  const mandate = data.mandate === undefined ? aMandate() : data.mandate;
  const products = data.products ?? [aProduct()];
  const orders = data.orders ?? [anOrder()];
  return {
    activeMandate: async (userId) => (mandate && mandate.user_id === userId ? mandate : null),
    product: async (productId) => products.find((p) => p.id === productId) ?? null,
    standingOrder: async (orderId) => orders.find((o) => o.id === orderId) ?? null,
    spentThisMonth: async () => data.spent ?? 0,
  };
}
