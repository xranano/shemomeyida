"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// Anano (A8): the wallet site's header and navigation.

const NAV = [
  { href: "/", label: "აქტივობა" },
  { href: "/orders", label: "ბრძანებები" },
  { href: "/setup", label: "მანდატი და ბარათი" },
];

/** "4444 33** **** 6666" or "•••• 6666" → "•••• 6666". */
function lastFour(masked: string): string {
  const digits = masked.replace(/\D/g, "");
  return `•••• ${digits.slice(-4)}`;
}

export function Wordmark({ className = "text-[34px]" }: { className?: string }) {
  return (
    <span className={`logo-font inline-flex items-center font-normal text-night ${className}`}>
      <span className="tracking-[0.04em]">
        შემომე<span className="text-sky-logo">ყ</span>იდა
      </span>
      <span aria-hidden className="mb-[0.28em] ml-1 inline-block h-1.5 w-1.5 self-end rounded-full bg-violet" />
    </span>
  );
}

export function WalletHeader({ maskedCard }: { maskedCard: string | null }) {
  const path = usePathname();
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex min-h-12 max-w-[1240px] flex-wrap items-center gap-x-10 gap-y-4 px-8 py-3.5">
        <Link href="/" aria-label="შემომეყიდა — მთავარი" className="flex items-center no-underline">
          <Wordmark />
        </Link>
        <nav aria-label="მთავარი მენიუ" className="flex flex-1 flex-wrap gap-x-2 gap-y-1 text-base">
          {NAV.map((item) => {
            const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`press rounded-[10px] px-3.5 py-3 no-underline ${
                  active ? "bg-violet-soft font-semibold text-violet-ink" : "text-body hover:bg-surface"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3">
          {maskedCard && (
            <Link
              href="/setup"
              className="inline-flex items-center gap-2 py-2 text-sm font-medium text-body no-underline"
            >
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
              {lastFour(maskedCard)}
            </Link>
          )}
          <button
            type="button"
            aria-label="პროფილი: ანანო"
            className="press h-11 w-11 cursor-pointer rounded-full border-0 bg-night text-[15px] font-bold text-lilac"
          >
            ან
          </button>
        </div>
      </div>
    </header>
  );
}
