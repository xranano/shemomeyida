"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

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
  const headerRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Phones: the menu opens from a button. It stays open only on the page it was opened on,
  // so moving to another page closes it without an effect.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  const close = () => setOpenOn(null);

  // While open: Escape or a tap outside the header closes it.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenOn(null);
      buttonRef.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setOpenOn(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <header ref={headerRef} className="relative border-b border-line bg-white">
      {/* Phones (below md): logo, card, avatar and a menu button on one row; the menu drops down under the header.
          md to xl: the menu is a second row. xl and up: everything on one row, as on the design canvas. */}
      <div className="mx-auto flex min-h-12 max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 sm:px-5 md:px-8 md:pb-1.5 xl:gap-x-10 xl:gap-y-4 xl:py-3.5">
        <Link href="/" aria-label="შემომეყიდა — მთავარი" className="flex min-h-11 items-center no-underline">
          <Wordmark className="text-[24px] sm:text-[28px] xl:text-[34px]" />
        </Link>
        {/* Signed out: no menu, every page would only send you to sign-in. */}
        {email && (
          <nav
            id="wallet-menu"
            aria-label="მთავარი მენიუ"
            className={`${
              open
                ? "menu-enter absolute inset-x-0 top-full z-30 flex flex-col gap-1 border-b border-line bg-white px-4 pt-2 pb-4 shadow-[0_16px_24px_-16px_rgba(8,9,26,0.25)] sm:px-5"
                : "hidden"
            } md:static md:z-auto md:order-last md:flex md:w-full md:flex-row md:gap-1 md:border-0 md:bg-transparent md:px-0 md:pt-0 md:pb-0 md:shadow-none xl:order-none xl:w-auto xl:flex-1 xl:flex-wrap xl:gap-x-2 xl:gap-y-1`}
          >
            {NAV.map((item) => {
            const active = item.href === "/" ? path === "/" : path.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={close}
                aria-current={active ? "page" : undefined}
                className={`press flex min-h-12 items-center rounded-[10px] px-3.5 text-base no-underline md:min-h-0 md:whitespace-nowrap md:px-3 md:py-2.5 md:text-[15px] xl:px-3.5 xl:py-3 xl:text-base ${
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
          {email && (
            <button
              ref={buttonRef}
              type="button"
              aria-label="მენიუ"
              aria-expanded={open}
              aria-controls="wallet-menu"
              onClick={() => setOpenOn(open ? null : path)}
              className="press -mr-2 inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-0 bg-transparent text-ink hover:bg-surface md:hidden"
            >
              <svg aria-hidden width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                {open ? (
                  <>
                    <line x1="6" y1="6" x2="18" y2="18" />
                    <line x1="18" y1="6" x2="6" y2="18" />
                  </>
                ) : (
                  <>
                    <line x1="4" y1="7" x2="20" y2="7" />
                    <line x1="4" y1="12" x2="20" y2="12" />
                    <line x1="4" y1="17" x2="20" y2="17" />
                  </>
                )}
              </svg>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
