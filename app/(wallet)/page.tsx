import { ActivityRefresh, NewRowHighlight } from "@/components/activity-refresh";
import type { Decision } from "@/lib/contracts";
import { formatGel } from "@/lib/money";
import { listActivity, type ActivityItem } from "./activity-data";
import { DEMO_USER_ID } from "./orders/data";

export const dynamic = "force-dynamic";

const DECISION_LABEL: Record<Decision, string> = {
  approved: "დამტკიცდა",
  needs_approval: "საჭიროებს დადასტურებას",
  denied: "უარყოფილია",
};

const DECISION_CLASS: Record<Decision, string> = {
  approved: "bg-green-100 text-green-800",
  needs_approval: "bg-amber-100 text-amber-800",
  denied: "bg-red-100 text-red-800",
};

const APPROVAL_LABEL: Record<NonNullable<ActivityItem["approvalStatus"]>, string> = {
  pending: "ელოდება თქვენს პასუხს",
  approved: "თქვენ დაადასტურეთ",
  rejected: "თქვენ უარყავით",
  expired: "ვადა გავიდა",
};

const timeFormat = new Intl.DateTimeFormat("ka-GE", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Asia/Tbilisi",
});

export default async function ActivityPage() {
  let items: ActivityItem[] = [];
  let failed = false;
  try {
    items = await listActivity(DEMO_USER_ID);
  } catch (e) {
    console.error(e);
    failed = true;
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      {/* 1.5 s, not 2 s: a refresh takes ~200 ms, so this keeps the worst case under the 2 s target. */}
      <ActivityRefresh intervalMs={1500} />
      <NewRowHighlight ids={items.map((i) => i.id)} />
      <h1 className="text-2xl font-semibold">აქტივობა</h1>
      <p className="mt-1 text-sm text-neutral-500">
        აგენტის ყიდვები, უარყოფები და დასადასტურებელი შეკვეთები. ახლდება ავტომატურად.
      </p>

      {failed ? (
        <p className="mt-8 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          აქტივობის ჩატვირთვა ვერ მოხერხდა. ვცდით ხელახლა…
        </p>
      ) : items.length === 0 ? (
        <div className="mt-8 rounded-lg border border-dashed p-8 text-center text-sm text-neutral-500">
          ჯერ არაფერი მომხდარა. როცა აგენტი რამეს იყიდის, აქ გამოჩნდება.
        </div>
      ) : (
        <ul className="mt-6 divide-y rounded-lg border">
          {items.map((item) => (
            <li
              key={item.id}
              id={`activity-${item.id}`}
              className="flex items-start justify-between gap-4 p-4 transition-colors duration-700"
            >
              <div className="min-w-0">
                <p className="truncate font-medium">{item.productName}</p>
                <p className="mt-0.5 text-xs text-neutral-500">
                  {item.shopId} ·{" "}
                  <time dateTime={item.createdAt}>{timeFormat.format(new Date(item.createdAt))}</time>
                </p>
                {item.messageKa && item.decision !== "approved" && (
                  <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-300">{item.messageKa}</p>
                )}
                {item.approvalStatus && (
                  <p className="mt-1 text-xs text-neutral-500">{APPROVAL_LABEL[item.approvalStatus]}</p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-semibold tabular-nums">{formatGel(item.amount)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${DECISION_CLASS[item.decision]}`}>
                  {DECISION_LABEL[item.decision]}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
