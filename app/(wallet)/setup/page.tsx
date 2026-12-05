import { formatGel } from "@/lib/money";
import { SHOPS, shopName } from "@/lib/shop/shops";
import { getActiveMandate, getMandateBudget } from "@/lib/wallet/mandates";
import { requirePageUser } from "@/lib/auth";
import { signMandateAction, startCardSaveAction } from "./actions";
import { getSavedCard } from "./data";

export const dynamic = "force-dynamic";

const CARD_NOTICES: Record<string, { text: string; ok: boolean }> = {
  saved: { text: "ბარათი შენახულია.", ok: true },
  failed: { text: "ბარათი ვერ შევინახეთ. სცადე თავიდან.", ok: false },
  start_failed: { text: "ბარათის შენახვა ვერ დავიწყეთ. სცადე თავიდან.", ok: false },
};

const MANDATE_NOTICES: Record<string, { text: string; ok: boolean }> = {
  signed: { text: "მანდატი ხელმოწერილია. აგენტი ახლა მხოლოდ ამ წესების შიგნით მოქმედებს.", ok: true },
  agree: { text: "ხელმოწერამდე მონიშნე თანხმობა.", ok: false },
  limit: { text: "თვიური ლიმიტი უნდა იყოს დადებითი რიცხვი.", ok: false },
  shops: { text: "აირჩიე ერთი მაღაზია მაინც.", ok: false },
  expiry: { text: "მოქმედების ვადა მომავალში უნდა იყოს.", ok: false },
  no_card: { text: "ჯერ შეინახე ბარათი.", ok: false },
  failed: { text: "მანდატი ვერ შევინახეთ. სცადე თავიდან.", ok: false },
};

const PROVIDERS: Record<string, string> = {
  mock: "სატესტო",
  flitt: "Flitt",
  tbc: "TBC",
};

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tbilisi" });

function brand(masked: string | null): string {
  const first = masked?.replace(/\D/g, "")[0];
  if (first === "4") return "Visa";
  if (first === "5" || first === "2") return "Mastercard";
  return "ბარათი";
}

function lastFour(masked: string | null): string {
  const digits = (masked ?? "").replace(/\D/g, "");
  return `•••• ${digits.length >= 4 ? digits.slice(-4) : "••••"}`;
}

/** The last day of next month, as YYYY-MM-DD: a sensible default expiry. */
function defaultExpiry(): string {
  const now = new Date();
  return dayKey.format(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0)));
}

function dateDots(iso: string): string {
  const [y, m, d] = dayKey.format(new Date(iso)).split("-");
  return `${d}.${m}.${y}`;
}

function MandateSummary({
  mandate,
  budget,
}: {
  mandate: NonNullable<Awaited<ReturnType<typeof getActiveMandate>>>;
  budget: Awaited<ReturnType<typeof getMandateBudget>>;
}) {
  const facts: [string, string][] = [
    ["თვიური ლიმიტი", formatGel(mandate.monthly_limit)],
    [
      "დარჩენილი ამ თვეში",
      budget ? `${formatGel(budget.remaining)} (დახარჯული ${formatGel(budget.spent_this_month)})` : "—",
    ],
    ["მაღაზიები", mandate.allowed_shops.map(shopName).join(", ")],
    ["მოქმედებს", `${dateDots(mandate.expires_at)}-მდე`],
  ];
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-surface p-5">
      <span className="text-[13px] font-semibold text-sky-ink">მოქმედი მანდატი</span>
      <dl className="m-0 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1">
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className="m-0 font-semibold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-sm text-body">ახალი მანდატის ხელმოწერა ამას გააუქმებს, ხოლო მის აქტიურ ბრძანებებს პაუზაზე დააყენებს.</p>
    </div>
  );
}

function Notice({ notice }: { notice: { text: string; ok: boolean } }) {
  return (
    <p
      role={notice.ok ? "status" : "alert"}
      className={`m-0 rounded-xl border-[1.5px] px-4 py-3 text-[15px] ${
        notice.ok ? "border-sky bg-white text-sky-ink" : "border-orange bg-white text-orange-ink"
      }`}
    >
      {notice.text}
    </p>
  );
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="5 12.5 10 17 19 7" />
    </svg>
  );
}

function Step({ n, done, current, children }: { n: number; done: boolean; current: boolean; children: React.ReactNode }) {
  return (
    <li
      aria-current={current ? "step" : undefined}
      className={`flex items-center gap-2.5 text-[15px] font-semibold ${
        done ? "text-sky-ink" : current ? "text-violet-ink" : "text-muted"
      }`}
    >
      <span
        aria-hidden
        className={`flex h-8 w-8 items-center justify-center rounded-full text-[15px] ${
          done ? "bg-sky text-night" : current ? "bg-violet text-white" : "bg-surface text-muted"
        }`}
      >
        {done ? <CheckIcon /> : n}
      </span>
      {children}
    </li>
  );
}

const FIELD = "flex min-h-[52px] items-center rounded-xl border-[1.5px] border-field px-3.5 transition-colors duration-150 focus-within:border-violet";
const INPUT = "min-w-0 flex-1 border-0 bg-transparent text-lg font-semibold text-ink outline-none";

export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ card?: string; mandate?: string }>;
}) {
  const { userId } = await requirePageUser();
  const { card: cardParam, mandate: mandateParam } = await searchParams;
  const cardNotice = cardParam ? CARD_NOTICES[cardParam] : undefined;
  const mandateNotice = mandateParam ? MANDATE_NOTICES[mandateParam] : undefined;
  const [card, mandate, budget] = await Promise.all([
    getSavedCard(userId),
    getActiveMandate(userId).catch(() => null),
    getMandateBudget(userId).catch(() => null),
  ]);

  const limitValue = mandate ? String(mandate.monthly_limit / 100) : "1000";
  const expiryValue = mandate ? dayKey.format(new Date(mandate.expires_at)) : defaultExpiry();
  const allowed = new Set(mandate?.allowed_shops ?? SHOPS.map((s) => s.id));

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-8 px-8 pb-[72px] pt-12">
      <div className="flex max-w-[700px] flex-col gap-2.5">
        <p className="m-0 text-sm font-semibold text-violet">ორი ნაბიჯი</p>
        <h1 className="m-0 text-[32px] font-bold leading-[1.2]">ბარათი და მანდატი</h1>
        <p className="m-0 text-base leading-[1.6] text-body">
          ბარათს ერთხელ ინახავ, მანდატს ერთხელ აწერ ხელს. ამის შემდეგ აგენტი მხოლოდ ამ წესების შიგნით მოქმედებს.
        </p>
      </div>

      <ol aria-label="ნაბიჯები" className="m-0 flex list-none flex-wrap items-center gap-3 p-0">
        <Step n={1} done={!!card} current={!card}>
          {card ? "ბარათი შენახულია" : "ბარათის შენახვა"}
        </Step>
        <li aria-hidden className="h-0.5 w-12 bg-field" />
        <Step n={2} done={!!mandate} current={!!card && !mandate}>
          {mandate ? "მანდატი ხელმოწერილია" : "მანდატის ხელმოწერა"}
        </Step>
      </ol>

      {cardNotice && <Notice notice={cardNotice} />}
      {mandateNotice && <Notice notice={mandateNotice} />}

      <div className="flex flex-wrap items-start gap-7">
        <section aria-labelledby="card-h" className="flex flex-[1_1_340px] flex-col gap-5 rounded-[20px] border border-line bg-white p-7">
          <h2 id="card-h" className="m-0 text-xl font-bold">
            1 · ბარათი
          </h2>
          {card ? (
            <>
              <div className="relative box-border flex aspect-[1.6] flex-col justify-between overflow-hidden rounded-[18px] bg-sky p-6 text-night">
                <div className="flex items-center justify-between">
                  <span className="text-[15px] font-bold">{brand(card.maskedCard)}</span>
                  <span className="rounded-full bg-night px-2.5 py-1 text-xs font-semibold text-sky-soft">ტოკენი შენახულია</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-[26px] font-bold tracking-[0.06em]">{lastFour(card.maskedCard)}</span>
                  <span className="text-sm font-medium">{PROVIDERS[card.provider] ?? card.provider}</span>
                </div>
              </div>
              <p className="m-0 text-[15px] leading-[1.6] text-body">
                ბარათი შენახულია გადახდის პროვაიდერის დაცულ გვერდზე. ნომერს ვერც ჩვენ ვხედავთ და ვერც აგენტი: ვინახავთ
                მხოლოდ ტოკენს.
              </p>
              <form action={startCardSaveAction}>
                <button
                  type="submit"
                  className="press min-h-11 cursor-pointer rounded-xl border-[1.5px] border-field bg-white px-[18px] text-[15px] font-semibold text-ink hover:bg-surface"
                >
                  ბარათის შეცვლა
                </button>
              </form>
            </>
          ) : (
            <>
              <div className="box-border flex aspect-[1.6] flex-col items-center justify-center gap-2 rounded-[18px] border-[1.5px] border-dashed border-field p-6 text-center text-muted">
                <span className="text-[15px] font-semibold">ბარათი ჯერ არ არის შენახული</span>
              </div>
              <p className="m-0 text-[15px] leading-[1.6] text-body">
                ბარათს გადახდის პროვაიდერის დაცულ გვერდზე შეიყვან. ნომერს ვერც ჩვენ ვნახავთ და ვერც აგენტი: ვინახავთ
                მხოლოდ ტოკენს.
              </p>
              <form action={startCardSaveAction}>
                <button
                  type="submit"
                  className="press min-h-11 cursor-pointer rounded-xl border-0 bg-violet px-[18px] text-[15px] font-semibold text-white hover:bg-violet-hover"
                >
                  ბარათის შენახვა
                </button>
              </form>
            </>
          )}
        </section>

        <section
          aria-labelledby="mandate-h"
          className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 rounded-[20px] border border-line bg-white p-7"
        >
          <h2 id="mandate-h" className="m-0 text-xl font-bold">
            2 · მანდატი
          </h2>

          {mandate && <MandateSummary mandate={mandate} budget={budget} />}

          <form action={signMandateAction} className="flex flex-col gap-6">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label htmlFor="limit" className="text-sm font-semibold">
                  თვიური ლიმიტი
                </label>
                <div className={FIELD}>
                  <input id="limit" name="limit" type="text" inputMode="decimal" defaultValue={limitValue} required className={INPUT} />
                  <span className="font-semibold text-muted">₾</span>
                </div>
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="expiry" className="text-sm font-semibold">
                  მოქმედების ვადა
                </label>
                <div className={FIELD}>
                  <input id="expiry" name="expiry" type="date" defaultValue={expiryValue} required className={INPUT} />
                </div>
              </div>
            </div>

            <fieldset className="m-0 flex flex-col gap-2.5 border-0 p-0">
              <legend className="pb-2.5 text-sm font-semibold">ნებადართული მაღაზიები</legend>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                {SHOPS.map((shop) => (
                  <label
                    key={shop.id}
                    className="flex min-h-[52px] cursor-pointer items-center gap-2.5 rounded-xl px-3.5 transition-[box-shadow,color] duration-150 text-body shadow-[inset_0_0_0_1.5px_var(--color-field)] has-[:checked]:font-semibold has-[:checked]:text-ink has-[:checked]:shadow-[inset_0_0_0_1.5px_var(--color-violet)]"
                  >
                    <input
                      type="checkbox"
                      name="shops"
                      value={shop.id}
                      defaultChecked={allowed.has(shop.id)}
                      className="h-[18px] w-[18px] accent-violet"
                    />
                    {shop.name_ka}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-col gap-3 border-t border-line-soft pt-5 text-body">
              <span className="text-[13px] font-semibold text-violet-ink">აგენტი ვერ შეძლებს</span>
              <div className="grid grid-cols-1 gap-3 text-sm leading-[1.5] sm:grid-cols-3">
                <span>მანდატის შექმნას ან გაზრდას</span>
                <span>ბრძანების თავად გააქტიურებას</span>
                <span>ბარათის ნომრის ნახვას</span>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-3 text-[15px] leading-[1.5] text-body">
              <input type="checkbox" name="agree" required className="mt-0.5 h-5 w-5 flex-none accent-violet" />
              ვეთანხმები, რომ ბარათიდან თანხა ჩამოიჭრება მხოლოდ ამ მანდატის ფარგლებში და ყოველ შესყიდვაზე მივიღებ
              ელფოსტას.
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={!card}
                className="press min-h-[52px] cursor-pointer rounded-xl border-0 bg-violet px-7 text-base font-bold text-white hover:bg-violet-hover disabled:cursor-not-allowed disabled:opacity-50"
              >
                {mandate ? "ახალი მანდატის ხელმოწერა" : "მანდატის ხელმოწერა"}
              </button>
              <span className="text-sm text-muted">
                {card ? "ნებისმიერ დროს შეგიძლია გააუქმო" : "ჯერ შეინახე ბარათი"}
              </span>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
