import type { Mandate, Product } from "./contracts";

// Stub data so nobody waits (task S3). Replaced by the database (U1, N1).
export const FIXTURE_PRODUCTS: Product[] = [
  {
    id: "airpods-4",
    shop_id: "shop-a",
    name: "Apple AirPods 4",
    model: "AirPods 4",
    condition: "new",
    price: 47900,
    delivery_fee: 500,
    currency: "GEL",
    in_stock: true,
    description: "ორიგინალი, 1 წლიანი გარანტია.",
  },
  {
    id: "galaxy-buds-3",
    shop_id: "shop-a",
    name: "Samsung Galaxy Buds 3",
    model: "Galaxy Buds 3",
    condition: "new",
    price: 39900,
    delivery_fee: 500,
    currency: "GEL",
    in_stock: true,
    description: "უსადენო ყურსასმენი.",
  },
  {
    id: "kindle-paperwhite",
    shop_id: "shop-b",
    name: "Amazon Kindle Paperwhite",
    model: "Kindle Paperwhite",
    condition: "new",
    price: 54900,
    delivery_fee: 0,
    currency: "GEL",
    in_stock: true,
    description: "ელექტრონული წიგნის მკითხველი.",
  },
];

export const FIXTURE_MANDATE: Mandate = {
  id: "mandate-demo",
  user_id: "user-demo",
  monthly_limit: 100000,
  allowed_shops: ["shop-a", "shop-b"],
  expires_at: "2026-12-31T23:59:59Z",
  status: "active",
};
