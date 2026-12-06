import Link from "next/link";
import { ActivityRefresh, NewRowHighlight } from "@/components/activity-refresh";
import { Dot, StatusTag, type Tone } from "@/components/status-tag";
import type { ReasonCode } from "@/lib/contracts";
import { formatGel } from "@/lib/money";
import { shopName } from "@/lib/shop/shops";
import { getActiveMandate, getMandateBudget } from "@/lib/wallet/mandates";
import { countAuditEntries, listActivity, type ActivityItem } from "./activity-data";
import { getAccountSummary, requirePageUser } from "@/lib/auth";
import { listOrders, type OrderRow } from "./orders/data";

export const dynamic = "force-dynamic";

const REASON_LABEL: Record<ReasonCode, string> = {
  over_limit: "ხარჯვის ლიმიტი გადაჭარბებულია",
  wrong_product: "პროდუქტი არ შეესაბამება დავალებას",
  shop_not_allowed: "მაღაზია არ არის ნებადართული",
  flagged_content: "საეჭვო შეთავაზება",
  order_not_confirmed: "დავალება არ არის დადასტურებული",
  order_expired: "დავალების ვადა ამოიწურა",
  out_of_stock: "მარაგში არ არის",
  payment_failed: "გადახდა ვერ მოხერხდა",
  mandate_inactive: "მანდატი არ არის აქტიური", // added by Ilo (I1)
  rate_limited: "ძალიან ბევრი მოთხოვნა", // added by Ilo (I8)
};

const APPROVAL_LABEL: Record<NonNullable<ActivityItem["approvalStatus"]>, string> = {
  pending: "საჭიროა შენი თანხმობა",
  approved: "შენ დაადასტურე",
  rejected: "შენ უარყავი",
  expired: "თანხმობის ვადა გავიდა",
};

const MONTH_GENITIVE = [
  "იანვრის", "თებერვლის", "მარტის", "აპრილის", "მაისის", "ივნისის",
  "ივლისის", "აგვისტოს", "სექტემბრის", "ოქტომბრის", "ნოემბრის", "დეკემბრის",
];

const TZ = "Asia/Tbilisi";
const clock = new Intl.DateTimeFormat("ka-GE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });
const dayMonth = new Intl.DateTimeFormat("ka-GE", { day: "numeric", month: "short", timeZone: TZ });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

function when(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (now.getTime() - d.getTime() < 60_000) return "ახლახან";
  if (dayKey.format(d) === dayKey.format(now)) return clock.format(d);
  return `${dayMonth.format(d)} ${clock.format(d)}`;
}

function dateDots(iso: string): string {
  const [y, m, d] = dayKey.format(new Date(iso)).split("-");
  return `${d}.${m}.${y}`;
}

function gelPlain(tetri: number): string {
  const gel = tetri / 100;
  return `${gel.toLocaleString("ru-RU", { maximumFractionDigits: 2 }).replace(/ /g, " ")} ₾`;
}

function status(item: ActivityItem): { tone: Tone; label: string } {
  if (item.decision === "approved") return { tone: "sky", label: "შეძენილია" };
  if (item.kind === "payment_failed") return { tone: "orange", label: "გადახდა ვერ მოხერხდა" };
  if (item.decision === "denied") {
    return { tone: "orange", label: item.reason ? `უარყოფილია · ${REASON_LABEL[item.reason]}` : "უარყოფილია" };
  }
  const approval = item.approvalStatus ?? "pending";
  const tone: Tone = approval === "pending" ? "violet" : approval === "approved" ? "sky" : "neutral";
  return { tone, label: APPROVAL_LABEL[approval] };
}

function FeedItem({ item }: { item: ActivityItem }) {
  const s = status(item);
  const meta = [when(item.createdAt), item.source === "standing_order" ? "შესყიდვის დავალებით" : "ჩატიდან"].join(" · ");
  const title = `${item.productName} · ${shopName(item.shopId)}`;
  const awaiting = item.decision === "needs_approval" && (item.approvalStatus ?? "pending") === "pending";

  if (awaiting) {
    return (
      <article
        id={`activity-${item.id}`}
        className="mb-2 flex items-start gap-[18px] rounded-2xl border-[1.5px] border-violet bg-white px-4 py-[18px] sm:px-6 sm:py-[22px] feed-enter"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusTag tone={s.tone}>{s.label}</StatusTag>
            <span className="text-[13px] text-muted">{meta}</span>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h3 className="m-0 min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{title}</h3>
            {item.amount !== null && (
              <span className="text-xl font-bold tabular-nums">{formatGel(item.amount)}</span>
            )}
          </div>
          {item.messageKa && <p className="m-0 text-[15px] leading-[1.55] text-body">{item.messageKa}</p>}
          <p className="m-0 pt-1 text-sm font-semibold text-violet-ink">
            დადასტურების ბმული ელფოსტაზე გამოგიგზავნეთ. გადაწყვეტილება შენს ხელშია.
          </p>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`activity-${item.id}`}
      className="flex items-start gap-[18px] border-b border-line-soft px-1 py-5 feed-enter"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <StatusTag tone={s.tone}>{s.label}</StatusTag>
          <span className="text-[13px] text-muted">
            <time dateTime={item.createdAt}>{meta}</time>
          </span>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h3 className="m-0 min-w-0 text-lg font-semibold [overflow-wrap:anywhere]">{title}</h3>
          {item.decision === "approved" && item.amount !== null && (
            <span className="text-xl font-bold tabular-nums">{formatGel(item.amount)}</span>
          )}
        </div>
        {item.messageKa && item.decision !== "approved" && (
          <p className="m-0 text-[15px] leading-[1.55] text-body">{item.messageKa}</p>
        )}
      </div>
    </article>
  );
}

const ORDER_STATUS: Record<OrderRow["status"], { tone: Tone; label: string }> = {
  pending_confirmation: { tone: "violet", label: "დადასტურების მოლოდინში" },
  active: { tone: "sky", label: "აქტიური" },
  paused: { tone: "neutral", label: "შეჩერებული" },
  cancelled: { tone: "neutral", label: "გაუქმებული" },
  done: { tone: "sky", label: "შესრულებული" },
};

function Check({ tone = "sky" }: { tone?: "sky" | "violet" }) {
  return (
    <span aria-hidden className={`flex ${tone === "sky" ? "text-sky-logo" : "text-violet"}`}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="5 12.5 10 17 19 7" />
      </svg>
    </span>
  );
}

export default async function ActivityPage() {
  const user = await requirePageUser();
  const { userId } = user;
  let failed = false;
  let mandateFailed = false;
  let ordersFailed = false;
  // All in parallel: the feed refreshes every second and must show a purchase within 2 s.
  const [items, mandate, budget, orders, auditCount, account] = await Promise.all([
    listActivity(userId).catch((e): ActivityItem[] => {
      console.error(e);
      failed = true;
      return [];
    }),
    getActiveMandate(userId).catch(() => {
      mandateFailed = true;
      return null;
    }),
    getMandateBudget(userId).catch(() => null),
    listOrders(userId).catch((): OrderRow[] => {
      ordersFailed = true;
      return [];
    }),
    countAuditEntries().catch(() => null),
    getAccountSummary(user).catch(() => null),
  ]);

  const liveOrders = orders
    .filter((o) => o.status === "pending_confirmation" || o.status === "active")
    .slice(0, 3);
  const today = dayKey.format(new Date());
  const blockedToday = items.filter(
    (i) => i.reason === "flagged_content" && dayKey.format(new Date(i.createdAt)) === today,
  ).length;
  const spentPct = budget && budget.monthly_limit > 0 ? (budget.spent_this_month / budget.monthly_limit) * 100 : 0;
  const month = MONTH_GENITIVE[Number(dayKey.format(new Date()).split("-")[1]) - 1];

  return (
    <>
      {/* 1 s, not 2 s: a render takes up to ~0.6 s (U4 feed + budget + orders), so this keeps the worst case under the 2 s target. */}
      <ActivityRefresh intervalMs={1000} />
      <NewRowHighlight ids={items.map((i) => i.id)} />

      <section className="relative overflow-hidden border-b border-line-soft bg-white text-ink">
        <div className="relative mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-8 px-4 pb-10 pt-8 sm:px-5 md:gap-10 md:px-8 md:pb-16 md:pt-14">
          <div className="flex max-w-[680px] flex-[1_1_520px] flex-col gap-[18px]">
            <p className={`m-0 text-[15px] font-semibold ${mandate ? "text-violet" : "text-orange-ink"}`}>
              {mandate ? "შესყიდვების წესები აქტიურია" : mandateFailed ? "მანდატი ვერ ჩაიტვირთა" : "შესყიდვების წესები ჯერ არ გაგიაქტიურებია"}
            </p>
            <h1 className="m-0 text-[30px] font-bold sm:text-[34px] md:text-[40px] leading-[1.2]">
              შენ ადგენ წესებს.
              <br />
              აგენტი შენ ნაცვლად ყიდულობს.
            </h1>
            <p className="m-0 max-w-[560px] text-lg leading-[1.6] text-body">
              უთხარი აგენტს, რისი შეძენა გსურს და რა პირობებით. თითოეული შესყიდვის წინ ვამოწმებთ, შეესაბამება თუ არა ის შენ მიერ განსაზღვრულ წესებსა და ბიუჯეტს. შენი ბარათის
              მონაცემები აგენტისთვის მიუწვდომელია.
            </p>
            <Link
              href="/connect"
              className="press inline-flex min-h-11 items-center self-start rounded-xl bg-violet px-5 text-[15px] font-semibold text-white no-underline hover:bg-violet-hover"
            >
              დააკავშირე აგენტი
            </Link>
          </div>

          {mandate && budget ? (
            <div className="flex flex-[0_1_400px] flex-col gap-[18px] rounded-[20px] bg-night p-5 text-white sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[15px] text-night-text">{month} ბიუჯეტი</span>
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-sky-soft">
                  <Dot className="bg-sky" />
                  აქტიურია
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-[36px] font-bold sm:text-[44px] tracking-[-0.02em] tabular-nums">{formatGel(budget.remaining)}</span>
                <span className="text-base text-faint">თვიური ლიმიტი: {gelPlain(budget.monthly_limit)}</span>
              </div>
              <div
                role="img"
                aria-label={`დახარჯულია ბიუჯეტის ${Math.round(spentPct)}%`}
                className="h-2.5 overflow-hidden rounded-full bg-night-2"
              >
                <div className="h-full rounded-full bg-sky" style={{ width: `${Math.min(100, spentPct)}%` }} />
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="flex flex-col gap-1">
                  <span className="text-faint">დახარჯულია</span>
                  <span className="font-semibold tabular-nums">{formatGel(budget.spent_this_month)}</span>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-faint">მოქმედების ვადა</span>
                  <span className="font-semibold">{dateDots(mandate.expires_at)}-მდე</span>
                </div>
              </div>
              <span className="text-sm text-faint">{mandate.allowed_shops.map(shopName).join(" · ")}</span>
            </div>
          ) : mandate || mandateFailed ? (
            <div role="alert" className="flex flex-[0_1_400px] flex-col gap-4 rounded-[20px] bg-night p-5 text-white sm:p-7">
              <span className="text-[15px] text-night-text">ბიუჯეტი</span>
              <p className="m-0 text-lg leading-[1.5]">ბიუჯეტი ახლა ვერ ჩაიტვირთა. გვერდი თავად განახლდება რამდენიმე წამში.</p>
            </div>
          ) : (
            <div className="flex flex-[0_1_400px] flex-col gap-4 rounded-[20px] bg-night p-5 text-white sm:p-7">
              <span className="text-[15px] text-night-text">შენი ბიუჯეტი</span>
              <p className="m-0 text-lg leading-[1.5]">განსაზღვრე ბიუჯეტი და შესყიდვების წესები, რომ აგენტმა შენ ნაცვლად შეძლოს სასურველი პროდუქტების შეძენა.</p>
              <Link
                href="/setup"
                className="press inline-flex min-h-11 items-center self-start rounded-xl bg-violet px-5 text-[15px] font-semibold text-white no-underline hover:bg-violet-hover"
              >
                შესყიდვების წესების განსაზღვრა
              </Link>
            </div>
          )}
        </div>
      </section>

      <main className="mx-auto flex max-w-[1240px] flex-wrap items-start gap-8 px-4 pb-14 pt-8 sm:px-5 md:px-8 md:pb-[72px] md:pt-10">
        <section aria-labelledby="feed-h" className="flex min-w-0 flex-[999_1_560px] flex-col">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 id="feed-h" className="m-0 text-[26px] font-bold">
              აქტივობის ისტორია
            </h2>
            <span className="inline-flex items-center gap-2 text-sm text-muted">
              <span aria-hidden className="h-2.5 w-2.5 rounded-full bg-sky" />
              ახლდება ავტომატურად
            </span>
          </div>

          {failed ? (
            <p role="alert" className="m-0 rounded-2xl border-[1.5px] border-orange bg-white px-6 py-5 text-[15px] text-orange-ink">
              აქტივობის ისტორია ვერ ჩაიტვირთა. ხელახლა ვცდილობთ…
            </p>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-field px-6 py-12 text-center text-[15px] text-muted">
              აქ გამოჩნდება აგენტის მიერ განხორციელებული შესყიდვები, შეჩერებული ოპერაციები და დადასტურების მოთხოვნები.
              {!mandate && !mandateFailed && (
                <>
                  <br />
                  დასაწყებად შეინახე ბარათი და მოაწერე ხელი მანდატს.
                </>
              )}
            </div>
          ) : (
            items.map((item) => <FeedItem key={item.id} item={item} />)
          )}
        </section>

        <aside className="flex flex-[1_1_320px] flex-col gap-5">
          <section aria-labelledby="ord-h" className="flex flex-col gap-4 rounded-[18px] border border-line bg-white p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 id="ord-h" className="m-0 text-lg font-bold">
                შესყიდვის დავალებები
              </h2>
              <Link href="/orders" className="shrink-0 whitespace-nowrap py-2.5 text-sm font-semibold text-violet no-underline transition-colors duration-150 hover:text-violet-hover">
                ყველას ნახვა →
              </Link>
            </div>
            {ordersFailed ? (
              <p role="alert" className="m-0 border-t border-line-soft pt-3.5 text-sm text-orange-ink">
                ბრძანებები ვერ ჩაიტვირთა. ვცდით ხელახლა…
              </p>
            ) : liveOrders.length === 0 ? (
              <p className="m-0 border-t border-line-soft pt-3.5 text-sm text-muted">აქტიური დავალებები ჯერ არ გაქვს. უთხარი აგენტს, რისი შეძენა გსურს და რა პირობებით.</p>
            ) : (
              liveOrders.map((o) => (
                <div key={o.id} className="flex flex-col gap-1.5 border-t border-line-soft pt-3.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-[15px] font-semibold">{o.model}</span>
                    <span
                      className={`text-right text-[13px] font-semibold ${
                        o.status === "active" ? "text-sky-ink" : "text-violet-ink"
                      }`}
                    >
                      {ORDER_STATUS[o.status].label}
                    </span>
                  </div>
                  <span className="text-sm text-muted">
                    {gelPlain(o.max_total)}-მდე · {dateDots(o.deadline)}-მდე
                  </span>
                </div>
              ))
            )}
          </section>

          <section aria-labelledby="sec-h" className="flex flex-col gap-3.5 rounded-[18px] border border-line bg-white p-5 sm:p-6">
            <h2 id="sec-h" className="m-0 text-lg font-bold">
              უსაფრთხოება
            </h2>
            {auditCount !== null && (
              <div className="flex items-center gap-3">
                <Check />
                <span className="text-[15px] text-body">მოქმედებების ისტორია · {auditCount} ჩანაწერი</span>
              </div>
            )}
            <div className="flex items-center gap-3">
              <Check />
              <span className="text-[15px] text-body">დღეს დაბლოკილია {blockedToday} საეჭვო შეთავაზება</span>
            </div>
            {account && (
              <div className="flex items-center gap-3">
                <span aria-hidden className={`flex ${account.has_mcp_secret ? "text-violet" : "text-faint"}`}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
                  </svg>
                </span>
                <span className="text-[15px] text-body">
                  {account.has_mcp_secret ? (
                    "ჩატის აგენტი დაკავშირებულია"
                  ) : (
                    <Link href="/connect" className="text-violet-ink">
                      ჩატის აგენტის დაკავშირება
                    </Link>
                  )}
                </span>
              </div>
            )}
          </section>
        </aside>
      </main>
    </>
  );
}
