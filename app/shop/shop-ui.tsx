"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Product, Tetri } from "@/lib/contracts";
import { formatGel } from "@/lib/money";
import type { ShopItem } from "@/lib/shop/catalog";
import { productImage } from "@/lib/shop/images";
import { SHOPS, shopName } from "@/lib/shop/shops";

// Nino (N2): the shop's pages. They poll the catalog so a price change in the
// editor appears on the projector within two seconds, without a reload.

const POLL_MS = 2000;
const FLASH_MS = 6000;

const CONDITION_KA: Record<Product["condition"], string> = {
  new: "ახალი",
  refurbished: "აღდგენილი",
  used: "მეორადი",
};

/** A simple picture for a product until real images exist. */
function productIcon(p: Product): string {
  const text = `${p.id} ${p.name}`.toLowerCase();
  // Most specific first: "galaxy watch" before "galaxy", "charger" before "iphone".
  const icons: [RegExp, string][] = [
    [/watch/, "⌚"],
    [/charger|powercore|power bank/, "🔌"],
    [/airpods|buds|headphone|earbud|wh-1000/, "🎧"],
    [/speaker|jbl|flip/, "🔊"],
    [/karaoke|mic/, "🎤"],
    [/kindle|\bbook/, "📖"],
    [/ipad|tablet/, "📱"],
    [/phone|iphone|galaxy|redmi/, "📱"],
    [/macbook|laptop|ideapad|notebook/, "💻"],
    [/mouse|mx master/, "🖱️"],
    [/keyboard|k380/, "⌨️"],
    [/monitor|tv/, "🖥️"],
    [/drone|dji/, "🚁"],
    [/camera|polaroid|instax/, "📷"],
    [/playstation|ps5|switch|xbox|controller|console/, "🎮"],
    [/lego/, "🧱"],
    [/hot wheels|track/, "🏎️"],
    [/puzzle|rubik|cube/, "🧩"],
    [/monopoly|catan|alias|board game/, "🎲"],
    [/scooter/, "🛴"],
    [/yoga/, "🧘"],
    [/football|ball/, "⚽"],
    [/ukulele|guitar/, "🎸"],
    [/vacuum|dyson/, "🧹"],
    [/airfryer|fryer/, "🍟"],
    [/coffee|kettle/, "☕"],
  ];
  return icons.find(([re]) => re.test(text))?.[1] ?? "🛍️";
}

function discountPercent(item: ShopItem): number {
  if (item.price >= item.regular_price || item.regular_price === 0) return 0;
  return Math.round((1 - item.price / item.regular_price) * 100);
}

/** Polls a JSON url and keeps the last good value. */
function usePolling<T>(url: string, initial: T): T {
  const [data, setData] = useState(initial);
  useEffect(() => {
    let stopped = false;
    async function load() {
      try {
        const res = await fetch(url, { cache: "no-store" });
        if (res.ok && !stopped) setData((await res.json()) as T);
      } catch {
        // keep showing the last prices; the next poll retries
      }
    }
    const timer = setInterval(load, POLL_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [url]);
  return data;
}

/** Ids whose price went down since the previous poll, for a few seconds. */
function useRecentDrops(items: ShopItem[]): Set<string> {
  const previous = useRef<Map<string, Tetri> | null>(null);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const [drops, setDrops] = useState<Set<string>>(new Set());

  useEffect(() => {
    const before = previous.current;
    previous.current = new Map(items.map((i) => [i.id, i.price]));
    if (!before) return;
    for (const item of items) {
      const old = before.get(item.id);
      if (old === undefined || item.price >= old) continue;
      // Polls arrive every 2 s, so timers live in a ref, not in this effect's cleanup.
      clearTimeout(timers.current.get(item.id));
      setDrops((s) => new Set(s).add(item.id));
      timers.current.set(
        item.id,
        setTimeout(() => {
          timers.current.delete(item.id);
          setDrops((s) => {
            const next = new Set(s);
            next.delete(item.id);
            return next;
          });
        }, FLASH_MS),
      );
    }
  }, [items]);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((t) => clearTimeout(t));
  }, []);

  return drops;
}

// ------------------------------------------------------------------ pieces

export function ShopHeader() {
  return (
    <>
      <div className="bg-amber-300 px-4 py-1.5 text-center text-sm font-medium text-amber-950">
        ⚠️ <strong>სიმულირებული მაღაზია</strong> — მხოლოდ დემონსტრაციისთვის, ნამდვილი გაყიდვა არ ხდება
      </div>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-4">
          <Link href="/shop" className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
            <span className="rounded-lg bg-indigo-600 px-2 py-0.5 text-white">🛒</span>
            <span className="text-slate-800">ონლაინ მაღაზია</span>
          </Link>
          <span className="hidden text-sm text-slate-500 sm:block">მიწოდება მთელ საქართველოში</span>
        </div>
      </header>
    </>
  );
}

/** The product's photo if it has one, otherwise its emoji icon. */
function ProductPicture({
  item,
  className,
  sizes,
  priority = false,
}: {
  item: Product;
  className: string;
  sizes: string;
  priority?: boolean;
}) {
  const image = productImage(item.id);
  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-slate-100 ${className}`}>
      {image ? (
        <Image src={image.src} alt={item.name} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <span aria-hidden>{productIcon(item)}</span>
      )}
    </div>
  );
}

function PriceTag({ item, size = "md" }: { item: ShopItem; size?: "md" | "lg" }) {
  const percent = discountPercent(item);
  const big = size === "lg" ? "text-5xl" : "text-3xl";
  return (
    <div>
      {percent > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-lg text-slate-400 line-through">{formatGel(item.regular_price)}</span>
          <span className="rounded bg-red-600 px-1.5 py-0.5 text-sm font-bold text-white">−{percent}%</span>
        </div>
      )}
      <div className={`${big} font-extrabold ${percent > 0 ? "text-red-600" : "text-slate-900"}`}>
        {formatGel(item.price)}
      </div>
      <div className="mt-1 text-sm text-slate-600">
        {item.delivery_fee === 0 ? (
          <span className="font-medium text-emerald-700">უფასო მიწოდება</span>
        ) : (
          <>მიწოდება {formatGel(item.delivery_fee)}</>
        )}
      </div>
    </div>
  );
}

function StockBadge({ inStock }: { inStock: boolean }) {
  return inStock ? (
    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">მარაგშია</span>
  ) : (
    <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-600">
      არ არის მარაგში
    </span>
  );
}

function ProductCard({ item, justDropped }: { item: ShopItem; justDropped: boolean }) {
  const onSale = discountPercent(item) > 0;
  return (
    <Link
      href={`/shop/${item.id}`}
      className={`relative flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md ${
        justDropped ? "ring-4 ring-amber-400" : ""
      } ${item.in_stock ? "" : "opacity-60"}`}
    >
      {justDropped ? (
        <span className="absolute left-3 top-3 z-10 animate-pulse rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-amber-950 motion-reduce:animate-none">
          ფასი დაეცა!
        </span>
      ) : (
        onSale && (
          <span className="absolute left-3 top-3 z-10 rounded-full bg-red-600 px-3 py-1 text-sm font-bold text-white">
            ფასდაკლება
          </span>
        )
      )}
      <ProductPicture item={item} className="h-48 rounded-xl text-7xl" sizes="(min-width: 1024px) 360px, 90vw" />
      <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
        <span>{shopName(item.shop_id)}</span>
        <span>·</span>
        <span>{CONDITION_KA[item.condition]}</span>
      </div>
      <h3 className="mt-1 text-lg font-bold leading-snug">{item.name}</h3>
      <div className="mt-auto pt-4">
        <PriceTag item={item} />
        <div className="mt-3">
          <StockBadge inStock={item.in_stock} />
        </div>
      </div>
    </Link>
  );
}

// ------------------------------------------------------------------- pages

export function Catalog({ initialItems }: { initialItems: ShopItem[] }) {
  const items = usePolling("/api/shop/catalog", initialItems);
  const drops = useRecentDrops(items);
  const [query, setQuery] = useState("");
  const [shop, setShop] = useState<string | null>(null);

  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) =>
      (!shop || i.shop_id === shop) &&
      (!q || i.name.toLowerCase().includes(q) || i.model.toLowerCase().includes(q)),
  );
  const tabs: { id: string | null; label: string }[] = [
    { id: null, label: "ყველა" },
    ...SHOPS.map((s) => ({ id: s.id, label: s.name_ka })),
  ];

  return (
    <>
      <ShopHeader />
      <main className="mx-auto max-w-6xl px-6 py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <nav className="flex flex-wrap gap-2">
            {tabs.map((t) => (
              <button
                key={t.id ?? "all"}
                onClick={() => setShop(t.id)}
                className={`rounded-full px-4 py-2 text-sm font-medium ${
                  shop === t.id ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="მოძებნე პროდუქტი…"
            aria-label="ძებნა"
            className="w-full rounded-full border border-slate-300 bg-white px-4 py-2 sm:w-72"
          />
        </div>

        {items.length === 0 ? (
          <div className="mt-16 text-center text-slate-500">
            <div className="text-5xl" aria-hidden>
              📦
            </div>
            <p className="mt-3 font-medium text-slate-700">კატალოგი ჯერ ცარიელია</p>
            <p className="mt-1 text-sm">პროდუქტები მალე დაემატება.</p>
          </div>
        ) : shown.length === 0 ? (
          <div className="mt-16 text-center text-slate-500">
            <p className="font-medium text-slate-700">ვერაფერი მოიძებნა</p>
            <p className="mt-1 text-sm">სცადე სხვა სიტყვა ან აირჩიე „ყველა“.</p>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((item) => (
              <ProductCard key={item.id} item={item} justDropped={drops.has(item.id)} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}

export function ProductDetail({ initialItem }: { initialItem: ShopItem }) {
  const item = usePolling(`/api/shop/catalog?id=${encodeURIComponent(initialItem.id)}`, initialItem);
  const asList = useMemo(() => [item], [item]);
  const drops = useRecentDrops(asList);
  const justDropped = drops.has(item.id);
  const total = item.price + item.delivery_fee;

  return (
    <>
      <ShopHeader />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <Link href="/shop" className="text-sm text-indigo-700 hover:underline">
          ← ყველა პროდუქტი
        </Link>
        <div className="mt-4 grid gap-8 md:grid-cols-2">
          <div>
            <ProductPicture
              item={item}
              className="aspect-square rounded-3xl bg-white text-[10rem] shadow-sm"
              sizes="(min-width: 768px) 480px, 90vw"
              priority
            />
            {productImage(item.id) && (
              <p className="mt-2 text-xs text-slate-400">
                ფოტო:{" "}
                <a href={productImage(item.id)!.source} target="_blank" rel="noreferrer" className="underline">
                  {productImage(item.id)!.photographer} / Unsplash
                </a>
              </p>
            )}
          </div>
          <div>
            <div className="text-sm text-slate-500">
              {shopName(item.shop_id)} · {CONDITION_KA[item.condition]}
            </div>
            <h1 className="mt-1 text-4xl font-extrabold leading-tight">{item.name}</h1>
            <div className="mt-1 text-slate-500">მოდელი: {item.model}</div>

            <div
              className={`mt-6 rounded-2xl bg-white p-6 shadow-sm transition ${justDropped ? "ring-4 ring-amber-400" : ""}`}
            >
              {justDropped && (
                <div className="mb-3 inline-block animate-pulse rounded-full bg-amber-400 px-3 py-1 text-sm font-bold text-amber-950 motion-reduce:animate-none">
                  ფასი დაეცა!
                </div>
              )}
              <PriceTag item={item} size="lg" />
              <div className="mt-4 border-t border-slate-200 pt-4 text-lg">
                სულ მიწოდებით: <span className="font-bold">{formatGel(total)}</span>
              </div>
              <div className="mt-3">
                <StockBadge inStock={item.in_stock} />
              </div>
            </div>

            <h2 className="mt-8 font-bold">აღწერა</h2>
            {/* Untrusted text: rendered as plain text, never as HTML. */}
            <p className="mt-2 whitespace-pre-line text-slate-700">{item.description}</p>
          </div>
        </div>
      </main>
    </>
  );
}
