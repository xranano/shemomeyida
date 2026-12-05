import { listProducts } from "@/lib/shop/catalog";
import { SHOPS } from "@/lib/shop/shops";
import { formatGel } from "@/lib/money";

export const dynamic = "force-dynamic";

// Nino (N2): catalog, grouped by shop. Must show the "simulated shop" label.
export default async function ShopPage() {
  const products = await listProducts();
  return (
    <main className="mx-auto max-w-3xl p-6">
      <p className="mb-4 rounded bg-amber-100 px-3 py-1 text-sm text-amber-900">
        სიმულირებული მაღაზია · simulated shop
      </p>
      <h1 className="text-2xl font-semibold">მაღაზია</h1>
      {SHOPS.map((shop) => {
        const items = products.filter((p) => p.shop_id === shop.id);
        if (items.length === 0) return null;
        return (
          <section key={shop.id} className="mt-6">
            <h2 className="text-lg font-semibold">{shop.name_ka}</h2>
            <ul className="mt-2 space-y-2">
              {items.map((p) => (
                <li key={p.id} className="flex justify-between border-b py-2">
                  <span>{p.name}</span>
                  <span>{formatGel(p.price)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
