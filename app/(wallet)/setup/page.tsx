import { DEMO_USER_ID } from "../orders/data";
import { startCardSaveAction } from "./actions";
import { getSavedCard } from "./data";

export const dynamic = "force-dynamic";

const NOTICES: Record<string, { text: string; ok: boolean }> = {
  saved: { text: "ბარათი შენახულია.", ok: true },
  failed: { text: "ბარათი ვერ შევინახეთ. სცადე თავიდან.", ok: false },
  start_failed: { text: "ბარათის შენახვა ვერ დავიწყეთ. სცადე თავიდან.", ok: false },
};

const PROVIDERS: Record<string, string> = {
  mock: "სატესტო",
  flitt: "Flitt",
  tbc: "TBC",
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("ka-GE", { year: "numeric", month: "short", day: "numeric" });
}

export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ card?: string }>;
}) {
  const { card: cardParam } = await searchParams;
  const notice = cardParam ? NOTICES[cardParam] : undefined;
  // TODO(U3): use the signed-in user instead of the demo user.
  const card = await getSavedCard(DEMO_USER_ID);

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">ბარათი და მანდატი</h1>
      <p className="mt-1 text-sm text-neutral-500">
        შეინახე ბარათი, რომ აგენტმა შენი სახელით იყიდოს მხოლოდ შენ მიერ დაშვებულ ფარგლებში.
      </p>

      {notice && (
        <p
          role={notice.ok ? "status" : "alert"}
          className={`mt-4 rounded-md border px-3 py-2 text-sm ${
            notice.ok ? "border-green-200 bg-green-50 text-green-800" : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {notice.text}
        </p>
      )}

      <section className="mt-6">
        <h2 className="mb-2 text-sm font-semibold text-neutral-600">ბარათი</h2>
        {card ? (
          <div className="rounded-lg border p-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono font-medium">{card.maskedCard ?? "•••• •••• •••• ••••"}</p>
                <p className="text-sm text-neutral-500">
                  {PROVIDERS[card.provider] ?? card.provider} · შენახულია {formatDate(card.createdAt)}
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-800">
                აქტიური
              </span>
            </div>
            <form action={startCardSaveAction} className="mt-4">
              <button type="submit" className="rounded-md border px-3 py-1.5 text-sm hover:bg-neutral-500/10">
                ბარათის შეცვლა
              </button>
            </form>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed p-4">
            <p className="text-sm text-neutral-500">ბარათი ჯერ არ არის შენახული.</p>
            <form action={startCardSaveAction} className="mt-3">
              <button
                type="submit"
                className="rounded-md bg-foreground px-4 py-1.5 text-sm font-medium text-background hover:opacity-80"
              >
                ბარათის შენახვა
              </button>
            </form>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-sm font-semibold text-neutral-600">მანდატი</h2>
        <p className="text-sm text-neutral-500">მანდატის ფორმა მალე დაემატება.</p>
      </section>
    </main>
  );
}
