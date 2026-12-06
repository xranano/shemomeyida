import Link from "next/link";
import { EmptyState, ErrorBanner } from "@/components/notice";
import { StatusTag, type Tone } from "@/components/status-tag";
import { formatGel } from "@/lib/money";
import { shopName } from "@/lib/shop/shops";
import { getMandateBudget } from "@/lib/wallet/mandates";
import { orderAction, type Move } from "./actions";
import { requirePageUser } from "@/lib/auth";
import { listOrders, type OrderRow } from "./data";

export const dynamic = "force-dynamic";

const STATUS: Record<OrderRow["status"], { label: string; tone: Tone }> = {
  pending_confirmation: { label: "დადასტურების მოლოდინში", tone: "violet" },
  active: { label: "აქტიური", tone: "sky" },
  paused: { label: "შეჩერებული", tone: "neutral" },
  cancelled: { label: "გაუქმებული", tone: "neutral" },
  done: { label: "შესრულებული", tone: "sky" },
};

const ERRORS: Record<string, { title: string; text: string }> = {
  stale: {
    title: "დავალების სტატუსი შეიცვალა",
    text: "დავალების სტატუსი ამასობაში შეიცვალა. შეამოწმე მიმდინარე სტატუსი და სცადე ხელახლა.",
  },
  db: {
    title: "ცვლილება ვერ შევინახეთ",
    text: "კავშირი ვერ დამყარდა. შენი დავალება უცვლელია. სცადე ხელახლა რამდენიმე წამში.",
  },
};

const FILTERS = [
  { key: "all", label: "ყველა" },
  { key: "active", label: "აქტიური" },
  { key: "paused", label: "შეჩერებული" },
  { key: "done", label: "შესრულებული" },
  { key: "cancelled", label: "გაუქმებული" },
] as const;
type FilterKey = (typeof FILTERS)[number]["key"];

const TZ = "Asia/Tbilisi";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });
const clock = new Intl.DateTimeFormat("ka-GE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TZ });

function dateDots(iso: string): string {
  const [y, m, d] = dayKey.format(new Date(iso)).split("-");
  return `${d}.${m}.${y}`;
}

function gelPlain(tetri: number): string {
  return `${(tetri / 100).toLocaleString("ru-RU", { maximumFractionDigits: 2 }).replace(/ /g, " ")} ₾`;
}

function MoveButton({
  id,
  move,
  className,
  formClassName = "inline",
  children,
}: {
  id: string;
  move: Move;
  className: string;
  formClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <form action={orderAction} className={formClassName}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="move" value={move} />
      <button type="submit" className={`press cursor-pointer font-semibold ${className}`}>
        {children}
      </button>
    </form>
  );
}

function PendingOrder({ order }: { order: OrderRow }) {
  const shops = order.mandates?.allowed_shops ?? [];
  const facts: [string, string, string?][] = [
    ["პროდუქტი", `${order.model}, ახალი`],
    ["შესყიდვის პირობა", `ჯამი ≤ ${gelPlain(order.max_total)}`],
    ["მაქს. ხარჯი მიტანის ჩათვლით", formatGel(order.max_total), "text-sky-soft"],
    ["ვადა", dateDots(order.deadline)],
    ["ნებადართული მაღაზიები", shops.length ? shops.map(shopName).join(", ") : "—"],
    ["შესყიდვების რაოდენობა", `მაქს. ${order.max_purchases}`],
  ];
  return (
    <section
      id={`order-${order.id}`}
      aria-labelledby={`pending-${order.id}`}
      // The chat's confirm link lands on /orders/<id>; /orders#order-<id> scrolls here and rings it.
      className="relative scroll-mt-24 overflow-hidden rounded-3xl bg-night p-5 text-white target:ring-4 target:ring-violet sm:p-7 md:p-9"
    >
      <div className="relative flex flex-wrap items-stretch gap-6 md:gap-8">
        <div className="flex min-w-0 flex-[1_1_380px] flex-col gap-4">
          <StatusTag tone="lilac" className="self-start text-sm">
            დადასტურების მოლოდინში
          </StatusTag>
          <h2 id={`pending-${order.id}`} className="m-0 text-[22px] font-bold [overflow-wrap:anywhere] sm:text-[26px]">
            {order.model}
          </h2>
          <blockquote className="m-0 p-0 text-[17px] leading-[1.6] text-night-quote [overflow-wrap:anywhere] sm:text-[19px]">„{order.description}“</blockquote>
          <span className="text-sm text-faint">
            შენი დავალება ჩატიდან · {clock.format(new Date(order.created_at))} ·{" "}
            <Link href={`/orders/${order.id}`} className="text-lilac no-underline hover:underline">
              ცალკე გახსნა
            </Link>
          </span>
        </div>
        <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-5">
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-4 sm:gap-x-6">
            {facts.map(([label, value, tone]) => (
              <div key={label} className="flex min-w-0 flex-col gap-1">
                <dt className="text-[13px] text-faint">{label}</dt>
                <dd className={`m-0 font-semibold [overflow-wrap:anywhere] ${tone ?? ""}`}>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-wrap gap-3">
            <MoveButton
              id={order.id}
              move="confirm"
              formClassName="flex flex-1 sm:inline sm:flex-none"
              className="min-h-12 w-full rounded-xl border-0 bg-violet px-6 text-base text-white hover:bg-violet-hover"
            >
              დადასტურება
            </MoveButton>
            <MoveButton
              id={order.id}
              move="cancel"
              formClassName="flex flex-1 sm:inline sm:flex-none"
              className="min-h-12 w-full rounded-xl border-[1.5px] border-night-line bg-transparent px-6 text-base text-white hover:bg-night-2"
            >
              უარყოფა
            </MoveButton>
          </div>
        </div>
      </div>
    </section>
  );
}

const CELL = "border-b border-line-soft px-4 py-[18px]";

function OrderActions({ order }: { order: OrderRow }) {
  const cancel = (
    <MoveButton
      id={order.id}
      move="cancel"
      className="min-h-11 border-0 bg-transparent px-3 text-sm text-orange-ink hover:underline"
    >
      გაუქმება
    </MoveButton>
  );
  if (order.status === "active") {
    return (
      <>
        <MoveButton
          id={order.id}
          move="pause"
          className="min-h-11 rounded-[10px] border-[1.5px] border-field bg-white px-4 text-sm text-ink hover:bg-surface"
        >
          დროებით შეჩერება
        </MoveButton>{" "}
        {cancel}
      </>
    );
  }
  if (order.status === "paused") {
    return (
      <>
        <MoveButton
          id={order.id}
          move="resume"
          className="min-h-11 rounded-[10px] border-0 bg-violet px-4 text-sm text-white hover:bg-violet-hover"
        >
          ხელახლა გააქტიურება
        </MoveButton>{" "}
        {cancel}
      </>
    );
  }
  if (order.status === "done") {
    return (
      <Link href="/" className="inline-block py-3 text-sm font-semibold text-violet no-underline transition-colors duration-150 hover:text-violet-hover">
        აქტივობის ნახვა →
      </Link>
    );
  }
  return null;
}

function StatusLabel({ o }: { o: OrderRow }) {
  return (
    <StatusTag tone={STATUS[o.status].tone}>
      {STATUS[o.status].label}
      {o.status === "done" && o.max_purchases > 1 ? ` · ${o.purchases_made}/${o.max_purchases}` : ""}
    </StatusTag>
  );
}

/** Phones and tablets: the order table as a list of cards (the table needs ~860 px). */
function OrderCards({ shown }: { shown: OrderRow[] }) {
  return (
    <ul className="m-0 flex list-none flex-col rounded-[18px] border border-line bg-white p-0 lg:hidden">
      {shown.length === 0 && (
        <li className="px-4 py-5 text-center text-[15px] text-muted">
          ამ ფილტრით ბრძანება არ არის.{" "}
          <Link href="/orders" className="inline-block py-2 font-semibold text-violet no-underline hover:text-violet-hover">
            ყველას ნახვა
          </Link>
        </li>
      )}
      {shown.map((o) => (
        <li key={o.id} className="flex flex-col gap-3 border-b border-line-soft px-4 py-4 last:border-b-0 sm:px-6">
          <div className="flex flex-col gap-1.5">
            <span className="text-base font-semibold [overflow-wrap:anywhere]">{o.model}</span>
            <StatusLabel o={o} />
          </div>
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-2 text-[15px] sm:grid-cols-3">
            <div className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-[13px] text-muted">მაქს. ხარჯი</dt>
              <dd className="m-0 tabular-nums">{formatGel(o.max_total)}</dd>
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <dt className="text-[13px] text-muted">ვადა</dt>
              <dd className="m-0 text-body">{dateDots(o.deadline)}</dd>
            </div>
            <div className="col-span-2 flex min-w-0 flex-col gap-0.5 sm:col-span-1">
              <dt className="text-[13px] text-muted">შესყიდვის პირობა</dt>
              <dd className="m-0 text-body">ჯამი ≤ {gelPlain(o.max_total)}</dd>
            </div>
          </dl>
          {(o.status === "active" || o.status === "paused" || o.status === "done") && (
            <div className="flex flex-wrap items-center gap-2">
              <OrderActions order={o} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; status?: string }>;
}) {
  const { userId } = await requirePageUser();
  const { error, status: statusParam } = await searchParams;
  const [orders, budget] = await Promise.all([
    listOrders(userId),
    // undefined: the budget could not be read; null: there is no active mandate.
    getMandateBudget(userId).catch(() => undefined),
  ]);
  const pending = orders.filter((o) => o.status === "pending_confirmation");
  const rest = orders.filter((o) => o.status !== "pending_confirmation");

  const counts: Record<FilterKey, number> = {
    all: rest.length,
    active: rest.filter((o) => o.status === "active").length,
    paused: rest.filter((o) => o.status === "paused").length,
    done: rest.filter((o) => o.status === "done").length,
    cancelled: rest.filter((o) => o.status === "cancelled").length,
  };
  const filter: FilterKey = FILTERS.some((f) => f.key === statusParam) ? (statusParam as FilterKey) : "all";
  const shown = filter === "all" ? rest : rest.filter((o) => o.status === filter);

  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-6 px-4 pb-14 pt-7 sm:px-5 md:gap-8 md:px-8 md:pb-[72px] md:pt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-[640px] flex-col gap-2.5">
          <p className="m-0 text-sm font-semibold text-violet">შენი შესყიდვების წესების ფარგლებში</p>
          <h1 className="m-0 text-[26px] font-bold sm:text-[32px] leading-[1.2]">შესყიდვის დავალებები</h1>
          <p className="m-0 text-base leading-[1.6] text-body">
            უთხარი აგენტს, რისი შეძენა გსურს და რა პირობებით. დავალება მხოლოდ შენი დადასტურების შემდეგ გააქტიურდება.
          </p>
        </div>
        {budget && (
          <div className="flex flex-col gap-1 sm:items-end">
            <span className="text-sm text-muted">დარჩენილი ბიუჯეტი</span>
            <span className="text-[28px] font-bold tabular-nums">{formatGel(budget.remaining)}</span>
          </div>
        )}
      </div>

      {error && ERRORS[error] && <ErrorBanner title={ERRORS[error].title}>{ERRORS[error].text}</ErrorBanner>}

      {orders.length === 0 ? (
        budget === null ? (
          <EmptyState title="ბრძანებები ჯერ არ არის" action={{ href: "/setup", label: "მანდატის ხელმოწერა" }}>
            ბრძანება მანდატის შიგნით მოქმედებს. ჯერ შეინახე ბარათი და მოაწერე ხელი მანდატს, მერე სთხოვე აგენტს
            ბრძანების შედგენა.
          </EmptyState>
        ) : (
          <EmptyState title="შესყიდვის დავალებები ჯერ არ გაქვს">
            უთხარი აგენტს, რისი შეძენა გსურს. მაგალითად: „მიყიდე AirPods, როცა ფასი 450 ლარზე ნაკლები იქნება“. შენი დავალება აქ გამოჩნდება
            და შეძლებ მის დადასტურებას.
          </EmptyState>
        )
      ) : (
        <>
          {pending.map((o) => (
            <PendingOrder key={o.id} order={o} />
          ))}

          {rest.length > 0 && (
            <section aria-labelledby="list-h" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="list-h" className="m-0 text-[22px] font-bold">
                  ყველა დავალება
                </h2>
                <nav aria-label="ფილტრი" className="no-scrollbar flex max-w-full gap-1.5 overflow-x-auto rounded-xl bg-surface p-1 md:flex-wrap">
                  {FILTERS.filter((f) => f.key === "all" || counts[f.key] > 0).map((f) => {
                    const on = f.key === filter;
                    return (
                      <Link
                        key={f.key}
                        href={f.key === "all" ? "/orders" : `/orders?status=${f.key}`}
                        aria-current={on ? "true" : undefined}
                        className={`press inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-[9px] px-3.5 text-sm no-underline md:min-h-10 ${
                          on ? "bg-white font-semibold text-ink" : "text-body hover:bg-white/60"
                        }`}
                      >
                        {f.label} · {counts[f.key]}
                      </Link>
                    );
                  })}
                </nav>
              </div>

              <OrderCards shown={shown} />

              <div className="hidden overflow-x-auto rounded-[18px] border border-line bg-white lg:block">
                <table className="w-full min-w-[860px] border-collapse text-[15px]">
                  <thead>
                    <tr className="text-left text-[13px] text-muted">
                      <th scope="col" className={`${CELL} px-6 font-semibold`}>დავალება</th>
                      <th scope="col" className={`${CELL} font-semibold`}>შესყიდვის პირობა</th>
                      <th scope="col" className={`${CELL} font-semibold`}>მაქს. ხარჯი</th>
                      <th scope="col" className={`${CELL} font-semibold`}>ვადა</th>
                      <th scope="col" className={`${CELL} font-semibold`}>სტატუსი</th>
                      <th scope="col" className={`${CELL} px-6 text-right font-semibold`}>მართვა</th>
                    </tr>
                  </thead>
                  <tbody className="[&>tr:last-child>td]:border-b-0">
                    {shown.length === 0 && (
                      <tr>
                        <td colSpan={6} className={`${CELL} px-6 text-center text-muted`}>
                          ამ ფილტრით ბრძანება არ არის.{" "}
                          <Link href="/orders" className="font-semibold text-violet no-underline hover:text-violet-hover">
                            ყველას ნახვა
                          </Link>
                        </td>
                      </tr>
                    )}
                    {shown.map((o) => (
                      <tr key={o.id}>
                        <td className={`${CELL} px-6 font-semibold`}>{o.model}</td>
                        <td className={`${CELL} text-body`}>ჯამი ≤ {gelPlain(o.max_total)}</td>
                        <td className={`${CELL} tabular-nums`}>{formatGel(o.max_total)}</td>
                        <td className={`${CELL} text-body`}>{dateDots(o.deadline)}</td>
                        <td className={CELL}>
                          <StatusLabel o={o} />
                        </td>
                        <td className={`${CELL} whitespace-nowrap px-6 py-3 text-right`}>
                          <OrderActions order={o} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
