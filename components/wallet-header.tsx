"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Anano (A8): the wallet site's header and navigation.

const NAV = [
  { href: "/", label: "აქტივობა" },
  { href: "/orders", label: "შეკვეთები" },
  { href: "/setup", label: "ბარათი და მანდატი" },
];

export function WalletHeader() {
  const path = usePathname();
  return (
    <header className="border-b border-neutral-200 bg-white">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-6 py-3">
        <Link href="/" className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <span className="rounded-md bg-neutral-900 px-1.5 py-0.5 text-sm text-white" aria-hidden>
            ₾
          </span>
          შემომეყიდა
        </Link>
        <nav className="flex gap-1 text-sm">
          {NAV.map((item) => {
            const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-md px-3 py-1.5 ${
                  active ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
