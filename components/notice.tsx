import Link from "next/link";

// Anano (A8): shared empty and error states for the wallet and shop pages.

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: string;
  title: string;
  children?: React.ReactNode;
  action?: { href: string; label: string };
}) {
  return (
    <div className="mt-8 rounded-[18px] border border-dashed border-field bg-white px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 text-4xl" aria-hidden>
          {icon}
        </div>
      )}
      <p className=" font-semibold text-neutral-800">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-neutral-500">{children}</div>}
      {action && (
        <Link
          href={action.href}
          className="press mt-5 inline-block rounded-md bg-violet px-4 py-3 text-sm md:py-2 font-medium text-white hover:bg-violet-hover"
        >
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function ErrorBanner({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div role="alert" className="mt-4 flex gap-3 rounded-lg border border-orange bg-white px-4 py-3 text-sm text-orange-ink">
      <span aria-hidden>⚠️</span>
      <div>
        {title && <p className="font-semibold">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}

/** Full-page fallback for error.tsx boundaries. Never shows the raw error. */
export function ErrorPage({ reset, homeHref = "/" }: { reset?: () => void; homeHref?: string }) {
  return (
    <main className="mx-auto max-w-xl px-5 py-12 text-center sm:px-6 sm:py-16">
      <div className="text-5xl" aria-hidden>
        🔌
      </div>
      <h1 className="mt-4 text-2xl font-semibold">დაფიქსირდა შეცდომა</h1>
      <p className="mt-2 text-neutral-500">მონაცემები ვერ ჩაიტვირთა. სცადე ხელახლა რამდენიმე წამში.</p>
      <div className="mt-6 flex justify-center gap-3">
        {reset && (
          <button
            type="button"
            onClick={reset}
            className="press rounded-md bg-violet px-4 py-3 text-sm md:py-2 font-medium text-white hover:bg-violet-hover"
          >
            ხელახლა ცდა
          </button>
        )}
        <Link href={homeHref} className="press rounded-md border border-neutral-300 px-4 py-3 text-sm md:py-2 hover:bg-neutral-100">
          მთავარ გვერდზე
        </Link>
      </div>
    </main>
  );
}

export function NotFoundPage({
  homeHref = "/",
  homeLabel = "მთავარ გვერდზე",
  standalone = true,
}: {
  homeHref?: string;
  homeLabel?: string;
  /** True outside any section layout (the root 404): paint our own light page instead of the browser theme. */
  standalone?: boolean;
}) {
  return (
    <main
      className={`mx-auto px-5 py-12 text-center sm:px-6 sm:py-16 ${standalone ? "min-h-screen bg-white text-ink" : "max-w-xl"}`}
    >
      <div className="text-5xl" aria-hidden>
        🔍
      </div>
      <h1 className="mt-4 text-2xl font-semibold">გვერდი ვერ მოიძებნა</h1>
      <p className="mt-2 text-neutral-500">ასეთი გვერდი არ არსებობს ან წაშლილია.</p>
      <Link
        href={homeHref}
        className="press mt-6 inline-block rounded-md bg-violet px-4 py-3 text-sm md:py-2 font-medium text-white hover:bg-violet-hover"
      >
        {homeLabel}
      </Link>
    </main>
  );
}
