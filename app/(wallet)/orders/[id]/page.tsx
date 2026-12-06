import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/auth";
import { formatGel } from "@/lib/money";
import { shopName } from "@/lib/shop/shops";
import { getSavedCard } from "../../setup/data";
import { orderAction } from "../actions";
import { getOrder } from "../data";

export const dynamic = "force-dynamic";

// Anano: the phone "confirm order" screen from the design canvas (Confirm). The link from the chat
// or an email opens it. Confirming needs the signed-in human: the agent cannot reach this action.

const TZ = "Asia/Tbilisi";
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: TZ });

function dateDots(iso: string): string {
  const [y, m, d] = dayKey.format(new Date(iso)).split("-");
  return `${d}.${m}.${y}`;
}

const DONE: Record<string, { title: string; text: string }> = {
  active: { title: "ბრძანება ჩაირთო", text: "აგენტი ფასს ადევნებს თვალს და იყიდის მხოლოდ ამ პირობებით." },
  paused: { title: "ბრძანება პაუზაზეა", text: "ის არაფერს იყიდის, სანამ შეკვეთების გვერდზე არ განაახლებ." },
  cancelled: { title: "ბრძანება გაუქმდა", text: "არაფერი შეიძინება. თუ ეს შენ არ გითქვამს, შეამოწმე, ვის აქვს წვდომა შენს ჩატზე." },
  done: { title: "ბრძანება შესრულდა", text: "ყიდვა უკვე მოხდა. დეტალები აქტივობაშია." },
};

const ERRORS: Record<string, string> = {
  stale: "ბრძანება უკვე შეიცვალა სხვაგან. ქვემოთ მისი ახლანდელი მდგომარეობაა.",
  db: "ცვლილება ვერ შევინახეთ. ბრძანება უცვლელია: სცადე თავიდან რამდენიმე წამში.",
};

export default async function ConfirmOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { userId } = await requirePageUser();
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const [order, card] = await Promise.all([getOrder(userId, id), getSavedCard(userId).catch(() => null)]);
  if (!order) notFound();

  const pending = order.status === "pending_confirmation";
  const done = DONE[order.status];
  const shops = order.mandates?.allowed_shops ?? [];
  const facts: [string, string, string?][] = [
    ["პროდუქტი", `${order.model}, ახალი`],
    ["მაქს. ჯამი", formatGel(order.max_total), "font-bold text-sky-soft"],
    ["ვადა", dateDots(order.deadline)],
    ["მაღაზიები", shops.length ? shops.map(shopName).join(", ") : "—"],
    ["ბარათი", card?.maskedCard ? `•••• ${card.maskedCard.replace(/\D/g, "").slice(-4)}` : "—"],
  ];

  return (
    <main className="flex justify-center px-0 sm:px-5 sm:py-10">
      <div className="feed-enter flex min-h-[calc(100dvh-77px)] w-full max-w-[440px] flex-col bg-night pb-10 text-white sm:min-h-0 sm:rounded-3xl">
        <div className="flex flex-col gap-3 px-6 pt-12">
          <p className="m-0 text-[13px] font-semibold text-lilac">{pending ? "ახალი ბრძანება" : "ბრძანება"}</p>
          <h1 className="m-0 text-[28px] font-bold leading-[1.25]">
            {pending ? "დაადასტურე, რომ ეს შენ თქვი" : (done?.title ?? order.model)}
          </h1>
          {!pending && done && <p className="m-0 text-[15px] leading-[1.55] text-night-text">{done.text}</p>}
        </div>

        {error && ERRORS[error] && (
          <p role="alert" className="mx-4 mb-0 mt-6 rounded-xl border border-orange px-4 py-3 text-sm leading-[1.5]">
            {ERRORS[error]}
          </p>
        )}

        <section
          aria-label="ბრძანების დეტალები"
          className="mx-4 mt-7 flex flex-col gap-4 rounded-[20px] border border-night-line bg-night-2 p-5"
        >
          <p className="m-0 text-[15px] leading-[1.55] text-night-quote">„{order.description}“</p>
          <div aria-hidden className="h-px bg-night-line" />
          <dl className="m-0 flex flex-col gap-3 text-[15px]">
            {facts.map(([label, value, tone]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt className="text-faint">{label}</dt>
                <dd className={`m-0 text-right font-semibold ${tone ?? ""}`}>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {pending && (
          <p className="mx-6 mb-0 mt-4 text-[13px] leading-[1.5] text-faint">
            აგენტს ამის დადასტურება არ შეუძლია: ბრძანება მხოლოდ შენი დაჭერის შემდეგ ჩაირთვება.
          </p>
        )}

        <div className="mt-auto flex flex-col gap-2.5 px-4 pt-10">
          {pending ? (
            <>
              <form action={orderAction}>
                <input type="hidden" name="id" value={order.id} />
                <input type="hidden" name="move" value="confirm" />
                <input type="hidden" name="from" value="detail" />
                <button
                  type="submit"
                  className="press min-h-14 w-full cursor-pointer rounded-[14px] border-0 bg-violet text-[17px] font-bold text-white hover:bg-violet-hover"
                >
                  დადასტურება
                </button>
              </form>
              <form action={orderAction}>
                <input type="hidden" name="id" value={order.id} />
                <input type="hidden" name="move" value="cancel" />
                <input type="hidden" name="from" value="detail" />
                <button
                  type="submit"
                  className="press min-h-[52px] w-full cursor-pointer rounded-[14px] border-[1.5px] border-night-line bg-transparent text-base font-semibold text-white hover:bg-night-2"
                >
                  ეს მე არ მითქვამს
                </button>
              </form>
            </>
          ) : (
            <Link
              href="/orders"
              className="press flex min-h-14 items-center justify-center rounded-[14px] bg-violet text-[17px] font-bold text-white no-underline hover:bg-violet-hover"
            >
              ყველა ბრძანება
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
