import { FIXTURE_PRODUCTS } from "@/lib/fixtures";
import { formatGel } from "@/lib/money";

// Nino (N2): catalog. Must show the "simulated shop" label.
export default function ShopPage() {
  return (
    <main className="mx-auto max-w-3xl p-6">
      <p className="mb-4 rounded bg-amber-100 px-3 py-1 text-sm text-amber-900">
        სიმულირებული მაღაზია · simulated shop
      </p>
      <h1 className="text-2xl font-semibold">მაღაზია</h1>
      <ul className="mt-4 space-y-2">
        {FIXTURE_PRODUCTS.map((p) => (
          <li key={p.id} className="flex justify-between border-b py-2">
            <span>{p.name}</span>
            <span>{formatGel(p.price)}</span>
          </li>
        ))}
      </ul>
    </main>
  );
}
