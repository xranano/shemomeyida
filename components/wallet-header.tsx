"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Anano (A8): the wallet site's header and navigation.

const NAV = [
  { href: "/", label: "აქტივობა" },
  { href: "/orders", label: "შესყიდვის დავალებები" },
  { href: "/setup", label: "შესყიდვების წესები და ბარათი" },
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

/** "nino.k@example.com" → "NI": two letters for the profile button. */
function initials(email: string): string {
  return email.replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase();
}

export function WalletHeader({ email, maskedCard }: { email: string | null; maskedCard: string | null }) {
  const path = usePathname();
  const navRef = useRef<HTMLElement>(null);

  // Phones: the menu is one row that scrolls sideways, so bring the current page's item into view.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = active.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }, [path]);

  return (
    <header className="border-b border-line bg-white">
      {/* Below xl (1280px): logo + card + avatar on one row, the menu on a scrollable row under it.
          xl and up: everything on one row, as on the design canvas. */}
      <div className="mx-auto flex min-h-12 max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-1 px-4 pt-2.5 pb-1.5 sm:px-5 md:px-8 xl:gap-x-10 xl:gap-y-4 xl:py-3.5">
        <Link href="/" aria-label="შემომეყიდა — მთავარი" className="flex min-h-11 items-center no-underline">
          <Wordmark className="text-[24px] sm:text-[28px] xl:text-[34px]" />
        </Link>
        {/* Signed out: no menu, every page would only send you to sign-in. */}
        {email && (
          <nav
            ref={navRef}
            aria-label="მთავარი მენიუ"
            className="no-scrollbar order-last -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-3 text-[15px] sm:-mx-5 sm:w-[calc(100%+2.5rem)] sm:px-4 md:-mx-8 md:w-[calc(100%+4rem)] md:px-7 xl:order-none xl:mx-0 xl:w-auto xl:flex-1 xl:flex-wrap xl:gap-x-2 xl:gap-y-1 xl:overflow-visible xl:px-0 xl:text-base"
          >
            {NAV.map((item) => {
            const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`press shrink-0 whitespace-nowrap rounded-[10px] px-3 py-2.5 no-underline xl:px-3.5 xl:py-3 ${
                  active ? "bg-violet-soft font-semibold text-violet-ink" : "text-body hover:bg-surface"
                }`}
              >
                {item.label}
              </Link>
            );
            })}
          </nav>
        )}
        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          {maskedCard && (
            <Link
              href="/setup"
              className="inline-flex min-h-11 items-center gap-2 text-sm font-medium whitespace-nowrap text-body no-underline max-[359px]:hidden"
            >
              <svg aria-hidden width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="2" y1="10" x2="22" y2="10" />
              </svg>
              {lastFour(maskedCard)}
            </Link>
          )}
          {email ? (
            <Link
              href="/profile"
              aria-label={`პროფილი: ${email}`}
              aria-current={path.startsWith("/profile") ? "page" : undefined}
              className="press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-night text-[15px] font-bold text-lilac no-underline"
            >
              {initials(email)}
            </Link>
          ) : (
            // On the sign-in page, offer sign-up instead, and the other way round.
            <Link
              href={path.startsWith("/sign-in") ? "/sign-up" : "/sign-in"}
              className="press rounded-[10px] px-3.5 py-3 text-base font-semibold text-violet-ink no-underline hover:bg-surface"
            >
              {path.startsWith("/sign-in") ? "რეგისტრაცია" : "შესვლა"}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
