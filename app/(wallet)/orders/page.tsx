import { formatGel } from "@/lib/money";
import { orderAction, type Move } from "./actions";
import { DEMO_USER_ID, listOrders, type OrderRow } from "./data";

export const dynamic = "force-dynamic";

const STATUS: Record<OrderRow["status"], { label: string; className: string }> = {
  pending_confirmation: { label: "მოლოდინში", className: "bg-amber-100 text-amber-800" },
  active: { label: "აქტიური", className: "bg-green-100 text-green-800" },
  paused: { label: "შეჩერებული", className: "bg-neutral-200 text-neutral-700" },
  cancelled: { label: "გაუქმებული", className: "bg-red-100 text-red-700" },
  done: { label: "შესრულებული", className: "bg-blue-100 text-blue-800" },
};

const ERRORS: Record<string, string> = {
  stale: "შეკვეთის სტატუსი უკვე შეიცვალა. გვერდი განახლდა, სცადე თავიდან.",
  db: "ვერ შევინახეთ ცვლილება. სცადე თავიდან.",
};

const BUTTONS: Record<OrderRow["status"], { move: Move; label: string; primary?: boolean }[]> = {
  pending_confirmation: [{ move: "confirm", label: "დაადასტურე", primary: true }],
  active: [
    { move: "pause", label: "შეაჩერე" },
    { move: "cancelActive", label: "გააუქმე" },
  ],
  paused: [
    { move: "resume", label: "განაახლე" },
    { move: "cancelPaused", label: "გააუქმე" },
  ],
  cancelled: [],
  done: [],
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("ka-GE", { year: "numeric", month: "short", day: "numeric" });
}

function OrderCard({ order }: { order: OrderRow }) {
  const status = STATUS[order.status];
  const shops = order.mandates?.allowed_shops ?? [];
  const pending = order.status === "pending_confirmation";
  return (
    <li className={`rounded-lg border p-4 ${pending ? "border-amber-300 bg-amber-50" : "bg-white"}`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="font-medium">{order.description}</p>
          <p className="text-sm text-neutral-500">მოდელი: {order.model}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${status.className}`}>
          {status.label}
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-neutral-500">მაქს. ჯამი</dt>
          <dd>{formatGel(order.max_total)}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">მაღაზიები</dt>
          <dd>{shops.length ? shops.join(", ") : "—"}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">ყიდვები</dt>
          <dd>
            {order.purchases_made} / {order.max_purchases}
          </dd>
        </div>
        <div>
          <dt className="text-neutral-500">შეიქმნა · ვადა</dt>
          <dd>
            {formatDate(order.created_at)} · {formatDate(order.deadline)}
          </dd>
        </div>
      </dl>
      {BUTTONS[order.status].length > 0 && (
        <div className="mt-4 flex gap-2">
          {BUTTONS[order.status].map((b) => (
            <form key={b.move} action={orderAction}>
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="move" value={b.move} />
              <button
                type="submit"
                className={
                  b.primary
                    ? "rounded-md bg-neutral-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-neutral-700"
                    : "rounded-md border px-3 py-1.5 text-sm hover:bg-neutral-100"
                }
              >
                {b.label}
              </button>
            </form>
          ))}
        </div>
      )}
    </li>
  );
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  // TODO(U3): use the signed-in user instead of the demo user.
  const orders = await listOrders(DEMO_USER_ID);
  const pending = orders.filter((o) => o.status === "pending_confirmation");
  const rest = orders.filter((o) => o.status !== "pending_confirmation");

  return (
    <main className="mx-auto max-w-3xl p-6">
      <h1 className="text-2xl font-semibold">მუდმივი შეკვეთები</h1>
      <p className="mt-1 text-sm text-neutral-500">
        აგენტის შექმნილი შეკვეთა ამოქმედდება მხოლოდ მას შემდეგ, რაც აქ დაადასტურებ.
      </p>

      {error && (
        <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {ERRORS[error] ?? ERRORS.db}
        </p>
      )}

      {orders.length === 0 ? (
        <p className="mt-8 text-sm text-neutral-500">
          შეკვეთები ჯერ არ არის. სთხოვე აგენტს: „იყიდე X, როცა ფასი Y-ზე დაბლა ჩამოვა“.
        </p>
      ) : (
        <>
          {pending.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold text-amber-800">დასადასტურებელი ({pending.length})</h2>
              <ul className="space-y-3">
                {pending.map((o) => (
                  <OrderCard key={o.id} order={o} />
                ))}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section className="mt-6">
              <h2 className="mb-2 text-sm font-semibold text-neutral-600">ყველა შეკვეთა</h2>
              <ul className="space-y-3">
                {rest.map((o) => (
                  <OrderCard key={o.id} order={o} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </main>
  );
}
