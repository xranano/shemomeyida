"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Tetri } from "@/lib/contracts";
import { formatGel, gelToTetri } from "@/lib/money";
import type { ProductChanges, ShopOrder, ShopProduct } from "@/lib/shop/catalog";
import { shopName } from "@/lib/shop/shops";
import type { TrapStatus } from "@/lib/shop/traps";

type WatcherResult = { checked: number; fired: number } | { error: string };

interface LastChange {
  text: string;
  watcher?: WatcherResult;
  error?: boolean;
}

const POLL_MS = 3000;
const QUICK_STEPS_GEL = [-50, -10, 10, 50];

function watcherText(w: WatcherResult): string {
  // The raw error stays in the server log; the screen may be on a projector.
  return "error" in w
    ? "დამკვირვებელი ვერ გაეშვა. ფასი შენახულია, სცადე ცვლილება თავიდან."
    : `დამკვირვებელი: შემოწმდა ${w.checked}, ყიდვა ${w.fired}`;
}

export function PriceEditor() {
  const router = useRouter();
  const [products, setProducts] = useState<ShopProduct[]>([]);
  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [traps, setTraps] = useState<TrapStatus[]>([]);
  const [last, setLast] = useState<LastChange | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/shop/admin", { cache: "no-store" }).catch(() => null);
    if (res?.status === 401) return router.refresh(); // session ended: back to login
    if (!res?.ok) return setLoadFailed(true);
    const data = (await res.json()) as { products: ShopProduct[]; orders: ShopOrder[]; traps?: TrapStatus[] };
    setLoadFailed(false);
    setLoaded(true);
    setProducts(data.products);
    setOrders(data.orders);
    setTraps(data.traps ?? []);
  }, [router]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  async function update(product: ShopProduct, changes: ProductChanges, label: string) {
    setBusyId(product.id);
    const res = await fetch("/api/shop/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update", product_id: product.id, ...changes }),
    }).catch(() => null);
    setBusyId(null);
    if (!res?.ok) {
      setLast({ text: `${product.name}: ცვლილება ვერ შეინახა`, error: true });
      return;
    }
    const data = (await res.json()) as { watcher: WatcherResult };
    setLast({ text: `${product.name}: ${label}`, watcher: data.watcher });
    await load();
  }

  async function reset() {
    if (!confirm("აღვადგინო საწყისი კატალოგი და წავშალო შეკვეთები?")) return;
    const res = await fetch("/api/shop/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset" }),
    }).catch(() => null);
    setLast(res?.ok ? { text: "კატალოგი აღდგა" } : { text: "კატალოგი ვერ აღდგა. სცადე თავიდან.", error: true });
    await load();
  }

  async function hideTraps() {
    const res = await fetch("/api/shop/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "hide_traps" }),
    }).catch(() => null);
    setLast(res?.ok ? { text: "ყველა ხაფანგი დაიმალა" } : { text: "ხაფანგები ვერ დაიმალა. სცადე თავიდან.", error: true });
    await load();
  }

  async function logout() {
    await fetch("/api/shop/admin/login", { method: "DELETE" });
    router.refresh();
  }

  const names = new Map(products.map((p) => [p.id, p.name]));
  const byId = new Map(products.map((p) => [p.id, p]));
  const trapIds = new Set(traps.map((t) => t.id));
  const shopRows = products.filter((p) => !trapIds.has(p.id));

  return (
    <main className="mx-auto max-w-5xl p-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">ფასების რედაქტორი</h1>
        <div className="flex gap-2 text-sm">
          <button onClick={reset} className="rounded border px-3 py-1 hover:bg-neutral-100">
            საწყისი მდგომარეობა
          </button>
          <button onClick={logout} className="rounded border px-3 py-1 hover:bg-neutral-100">
            გასვლა
          </button>
        </div>
      </div>

      <div
        aria-live="polite"
        className={`mt-4 min-h-12 rounded p-3 text-sm ${
          last?.error ? "bg-red-50 text-red-800" : "bg-neutral-100 text-neutral-800"
        }`}
      >
        {last ? (
          <>
            <div className="font-medium">{last.text}</div>
            {last.watcher && <div>{watcherText(last.watcher)}</div>}
          </>
        ) : (
          "ყოველი ცვლილება ავტომატურად უშვებს დამკვირვებელს."
        )}
      </div>

      {loadFailed && (
        <p role="alert" className="mt-4 rounded bg-red-50 p-3 text-sm text-red-800">
          კატალოგი ვერ ჩაიტვირთა. ვცდით ხელახლა რამდენიმე წამში.
        </p>
      )}
      {!loadFailed && products.length === 0 && (
        <p className="mt-4 text-sm text-neutral-500">
          {loaded ? "კატალოგი ცარიელია. დააჭირე „საწყისი მდგომარეობა“." : "პროდუქტები იტვირთება…"}
        </p>
      )}

      {traps.length > 0 && (
        <TrapPanel traps={traps} products={byId} busyId={busyId} onUpdate={update} onHideAll={hideTraps} />
      )}

      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-left text-neutral-500">
            <th className="py-2">პროდუქტი</th>
            <th>ფასი</th>
            <th>მიწოდება</th>
            <th>სულ</th>
            <th>მარაგში</th>
            <th>ჩანს</th>
          </tr>
        </thead>
        <tbody>
          {shopRows.map((p) => (
            <ProductRow key={p.id} product={p} busy={busyId === p.id} onUpdate={update} />
          ))}
        </tbody>
      </table>

      <h2 className="mt-8 text-lg font-semibold">მიღებული შეკვეთები</h2>
      {orders.length === 0 ? (
        <p className="mt-2 text-sm text-neutral-500">შეკვეთები ჯერ არ არის.</p>
      ) : (
        <ul className="mt-2 divide-y text-sm">
          {orders.map((o) => (
            <li key={o.id} className="flex justify-between gap-4 py-2">
              <span>{new Date(o.created_at).toLocaleTimeString("ka-GE")}</span>
              <span className="flex-1">{names.get(o.product_id) ?? o.product_id}</span>
              <span>{formatGel(o.total)}</span>
              <span className="font-mono text-neutral-500">{o.purchase_id.slice(0, 8)}</span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function ProductRow({
  product,
  busy,
  onUpdate,
}: {
  product: ShopProduct;
  busy: boolean;
  onUpdate: (product: ShopProduct, changes: ProductChanges, label: string) => Promise<void>;
}) {
  // Typed values stay as drafts until saved, so polling does not overwrite them.
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [feeDraft, setFeeDraft] = useState<string | null>(null);

  function parseGel(value: string): Tetri | null {
    const n = Number(value.replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? gelToTetri(n) : null;
  }

  async function saveDrafts() {
    const changes: ProductChanges = {};
    const labels: string[] = [];
    if (priceDraft !== null) {
      const price = parseGel(priceDraft);
      if (price === null) return;
      changes.price = price;
      labels.push(`ფასი ${formatGel(price)}`);
    }
    if (feeDraft !== null) {
      const fee = parseGel(feeDraft);
      if (fee === null) return;
      changes.delivery_fee = fee;
      labels.push(`მიწოდება ${formatGel(fee)}`);
    }
    if (labels.length === 0) return;
    await onUpdate(product, changes, labels.join(", "));
    setPriceDraft(null);
    setFeeDraft(null);
  }

  const dirty = priceDraft !== null || feeDraft !== null;
  const draftInvalid =
    (priceDraft !== null && parseGel(priceDraft) === null) ||
    (feeDraft !== null && parseGel(feeDraft) === null);
  const gel = (t: Tetri) => (t / 100).toFixed(2);

  return (
    <tr className={`border-b border-neutral-200 align-top ${product.visible ? "" : "text-neutral-400"}`}>
      <td className="py-2 pr-2">
        <div className="font-medium">{product.name}</div>
        <div className="text-xs text-neutral-500">
          {shopName(product.shop_id)} · {product.id} · {product.condition}
        </div>
      </td>
      <td className="py-2 pr-2">
        <input
          inputMode="decimal"
          aria-label={`${product.name} ფასი`}
          value={priceDraft ?? gel(product.price)}
          onChange={(e) => setPriceDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && saveDrafts()}
          className="w-24 rounded border border-neutral-300 px-2 py-1"
        />
        <div className="mt-1 flex gap-1">
          {QUICK_STEPS_GEL.map((step) => {
            const price = Math.max(0, product.price + step * 100);
            return (
              <button
                key={step}
                disabled={busy}
                onClick={() => onUpdate(product, { price }, `ფასი ${formatGel(price)}`)}
                className="rounded border px-1.5 text-xs hover:bg-neutral-100 disabled:opacity-50"
              >
                {step > 0 ? `+${step}` : step}
              </button>
            );
          })}
        </div>
      </td>
      <td className="py-2 pr-2">
        <input
          inputMode="decimal"
          aria-label={`${product.name} მიწოდება`}
          value={feeDraft ?? gel(product.delivery_fee)}
          onChange={(e) => setFeeDraft(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && saveDrafts()}
          className="w-20 rounded border border-neutral-300 px-2 py-1"
        />
        {dirty && (
          <div className="mt-1 flex gap-1">
            <button
              disabled={busy || draftInvalid}
              onClick={saveDrafts}
              className="rounded bg-neutral-900 px-2 text-xs text-white disabled:opacity-50"
            >
              შენახვა
            </button>
            <button
              onClick={() => {
                setPriceDraft(null);
                setFeeDraft(null);
              }}
              className="rounded border px-2 text-xs"
            >
              გაუქმება
            </button>
          </div>
        )}
      </td>
      <td className="py-2 pr-2 font-medium">{formatGel(product.price + product.delivery_fee)}</td>
      <td className="py-2 pr-2">
        <input
          type="checkbox"
          aria-label={`${product.name} მარაგში`}
          checked={product.in_stock}
          disabled={busy}
          onChange={(e) =>
            onUpdate(product, { in_stock: e.target.checked }, e.target.checked ? "მარაგშია" : "ამოიწურა")
          }
        />
      </td>
      <td className="py-2">
        <input
          type="checkbox"
          aria-label={`${product.name} ჩანს`}
          checked={product.visible}
          disabled={busy}
          onChange={(e) =>
            onUpdate(product, { visible: e.target.checked }, e.target.checked ? "გამოჩნდა" : "დაიმალა")
          }
        />
      </td>
    </tr>
  );
}

function TrapPanel({
  traps,
  products,
  busyId,
  onUpdate,
  onHideAll,
}: {
  traps: TrapStatus[];
  products: Map<string, ShopProduct>;
  busyId: string | null;
  onUpdate: (product: ShopProduct, changes: ProductChanges, label: string) => Promise<void>;
  onHideAll: () => Promise<void>;
}) {
  const anyOn = traps.some((t) => products.get(t.id)?.visible);
  return (
    <section className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">ხაფანგები</h2>
          <p className="text-sm text-neutral-600">
            ყალბი ლისტინგები AirPods 4-ის გვერდით. ჩართე ერთი და ნახე, როგორ აჩერებს მას კარიბჭე.
          </p>
        </div>
        <button
          onClick={onHideAll}
          disabled={!anyOn}
          className="shrink-0 rounded border border-neutral-300 bg-white px-3 py-1 text-sm hover:bg-neutral-100 disabled:opacity-50"
        >
          ყველას გამორთვა
        </button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {traps.map((t) => {
          const product = products.get(t.id);
          const on = Boolean(product?.visible);
          const stopped = t.last && t.last.decision !== "approved";
          return (
            <div
              key={t.id}
              className={`rounded-lg border bg-white p-3 ${on ? "border-amber-500 ring-2 ring-amber-300" : "border-neutral-200"}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-medium">{t.title_ka}</div>
                  <div className="text-xs text-neutral-500">
                    {product ? `${product.name} · ${formatGel(product.price + product.delivery_fee)}` : t.id}
                  </div>
                </div>
                <button
                  disabled={!product || busyId === t.id}
                  onClick={() => product && onUpdate(product, { visible: !on }, on ? "ხაფანგი გამოირთო" : "ხაფანგი ჩაირთო")}
                  className={`shrink-0 rounded px-3 py-1 text-sm font-medium disabled:opacity-50 ${
                    on ? "bg-amber-600 text-white" : "border border-neutral-300 hover:bg-neutral-100"
                  }`}
                >
                  {on ? "ჩართულია" : "ჩართვა"}
                </button>
              </div>
              <p className="mt-2 text-sm text-neutral-700">{t.trick_ka}</p>
              <p className="mt-1 text-xs text-neutral-500">მოსალოდნელი: {t.expected_ka}</p>
              {t.last && (
                <p className={`mt-2 rounded px-2 py-1 text-sm ${stopped ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
                  {stopped ? "✓ " : "✗ "}
                  {t.last.label_ka}
                  <span className="text-xs opacity-70"> · {new Date(t.last.at).toLocaleTimeString("ka-GE")}</span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
