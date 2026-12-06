import type { PurchaseRequest, PurchaseResult, StandingOrder, Tetri } from "@/lib/contracts";
import { formatGel } from "@/lib/money";
import { verifyToken, type LinkAction, type LinkPayload } from "./links";

// Nino (N6): what the links in an email do.
//
//   approve_purchase / reject_purchase -> Ilo's resolveApproval() (I4)
//   confirm_order / cancel_order       -> Ujera's confirmOrderById() / cancelOrder()
//
// GET  (the click)  -> check the token, show what it is about and ONE button. Nothing changes:
//                      mail scanners open links on their own, and must not approve anything.
// POST (the button) -> check the token again, burn its jti in used_action_links (single use),
//                      then act. The gateway re-checks everything on today's data.
//
// The logic takes its database calls as deps so it can be tested without Supabase.

export interface ApprovalView {
  user_id: string;
  request: PurchaseRequest;
  status: "pending" | "approved" | "rejected" | "expired";
  product_name: string;
  shop_name: string;
  total: Tetri;
}

export type OrderView = Pick<StandingOrder, "user_id" | "status" | "description" | "model" | "max_total" | "deadline">;

export interface ActionDeps {
  findApproval(purchaseId: string): Promise<ApprovalView | null>;
  findOrder(orderId: string): Promise<OrderView | null>;
  /** Marks the link used. False if it was used before. */
  useJti(jti: string): Promise<boolean>;
  /** Gives a link back when the answer could not be recorded, so the user can try again. */
  releaseJti(jti: string): Promise<void>;
  resolve(purchaseId: string, answer: "approve" | "reject"): Promise<PurchaseResult>;
  confirmOrder(orderId: string): Promise<StandingOrder>;
  cancelOrder(userId: string, orderId: string): Promise<StandingOrder>;
  /** The receipt email after an approved purchase. Never throws. */
  notify(request: PurchaseRequest, result: PurchaseResult): Promise<unknown>;
}

/** What a link is about. */
export type Subject = { type: "purchase"; view: ApprovalView } | { type: "order"; view: OrderView };

export type ActionPage =
  | { kind: "invalid"; status: 400 | 404 | 410 }
  | { kind: "confirm"; action: LinkAction; token: string; subject: Subject }
  | { kind: "done"; action: LinkAction; subject: Subject; result?: PurchaseResult }
  | { kind: "already"; subject: Subject }
  | { kind: "error" };

const ORDER_ACTIONS: LinkAction[] = ["confirm_order", "cancel_order"];

async function findSubject(action: LinkAction, id: string, deps: ActionDeps): Promise<Subject | null> {
  if (ORDER_ACTIONS.includes(action)) {
    const view = await deps.findOrder(id);
    return view && { type: "order", view };
  }
  const view = await deps.findApproval(id);
  return view && { type: "purchase", view };
}

/** Whether the link can still do something. */
function isOpen(action: LinkAction, s: Subject): boolean {
  if (s.type === "purchase") return s.view.status === "pending";
  if (action === "confirm_order") return s.view.status === "pending_confirmation";
  return ["pending_confirmation", "active", "paused"].includes(s.view.status);
}

/** The click: look, don't touch. */
export async function showAction(token: string | null, deps: ActionDeps, now = Date.now()): Promise<ActionPage> {
  const checked = check(token, now);
  if ("page" in checked) return checked.page;
  const { action, target_id } = checked.payload;
  const subject = await findSubject(action, target_id, deps);
  if (!subject) return { kind: "invalid", status: 404 };
  if (!isOpen(action, subject)) return { kind: "already", subject };
  return { kind: "confirm", action, token: token!, subject };
}

/** The button: use the link once and act. */
export async function runAction(token: string | null, deps: ActionDeps, now = Date.now()): Promise<ActionPage> {
  const checked = check(token, now);
  if ("page" in checked) return checked.page;
  const { action, target_id, jti } = checked.payload;
  const subject = await findSubject(action, target_id, deps);
  if (!subject) return { kind: "invalid", status: 404 };
  if (!isOpen(action, subject)) return { kind: "already", subject };
  if (!(await deps.useJti(jti))) return { kind: "already", subject };

  try {
    if (subject.type === "purchase") {
      const result = await deps.resolve(target_id, action === "approve_purchase" ? "approve" : "reject");
      // Receipt only for the approve link: a reject link that lost a race to another answer sends nothing.
      if (action === "approve_purchase" && result.decision === "approved") await deps.notify(subject.view.request, result);
      return { kind: "done", action, subject, result };
    }
    const order =
      action === "confirm_order" ? await deps.confirmOrder(target_id) : await deps.cancelOrder(subject.view.user_id, target_id);
    return { kind: "done", action, subject: { type: "order", view: order } };
  } catch (error) {
    // A wallet bad_transition means someone else moved the order first: show its state.
    if ((error as { code?: string })?.code === "bad_transition") {
      const fresh = await findSubject(action, target_id, deps);
      return fresh ? { kind: "already", subject: fresh } : { kind: "invalid", status: 404 };
    }
    console.error(`email action failed: ${error instanceof Error ? error.message : error}`);
    // The gateway may have moved part of the way (closed the approval, even charged) before it
    // failed. If it no longer waits for an answer, show that state; only give the link back if
    // nothing changed, so a retry can work.
    const fresh = await findSubject(action, target_id, deps).catch(() => null);
    if (fresh && !isOpen(action, fresh)) return { kind: "already", subject: fresh };
    await deps.releaseJti(jti).catch(() => undefined);
    return { kind: "error" };
  }
}

function check(token: string | null, now: number): { page: ActionPage } | { payload: LinkPayload } {
  if (!token) return { page: { kind: "invalid", status: 400 } };
  const verified = verifyToken(token, now);
  if (!verified.ok) return { page: { kind: "invalid", status: verified.error === "expired" ? 410 : 400 } };
  return { payload: verified.payload };
}

// --------------------------------------------------------------------- page

const PURPLE = "#6d4aff";
const BLUE = "#2563eb";
const ORANGE = "#f97316";
const GREY = "#6b7280";

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface Card {
  dot: string;
  status: string;
  title: string;
  body: string;
  quote?: string;
  rows?: [string, string][];
  form?: { token: string; label: string; filled: boolean };
  link?: { label: string; url: string };
}

function card(c: Card): string {
  const rows = (c.rows ?? [])
    .map(
      ([l, v]) =>
        `<tr><td style="padding:9px 0;border-top:1px solid #eef0f4;color:#6b7280;font-size:14px">${esc(l)}</td>` +
        `<td style="padding:9px 0;border-top:1px solid #eef0f4;text-align:right;color:#111827;font-size:14px">${esc(v)}</td></tr>`,
    )
    .join("");
  const button = (filled: boolean) =>
    `display:block;width:100%;box-sizing:border-box;padding:14px;border-radius:10px;font-size:15px;font-weight:700;font-family:inherit;text-align:center;text-decoration:none;cursor:pointer;` +
    (filled ? `background:${PURPLE};color:#fff;border:1px solid ${PURPLE}` : "background:#fff;color:#111827;border:1px solid #d1d5db");
  return `<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>შემომეყიდა.</title></head>
<body style="margin:0;background:#f3f4f8;font-family:'Noto Sans Georgian','Segoe UI',Arial,sans-serif">
<main style="max-width:440px;margin:40px auto;padding:28px;background:#fff;border-radius:16px">
<div style="font-size:24px;font-weight:700;color:${PURPLE};margin-bottom:18px">შემომეყიდა.</div>
<div style="font-size:13px;color:${c.dot};margin-bottom:12px"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${c.dot};margin-right:6px"></span>${esc(c.status)}</div>
<h1 style="margin:0;font-size:22px;line-height:1.35;color:#111827">${esc(c.title)}</h1>
<p style="font-size:14px;line-height:1.65;color:#4b5563">${esc(c.body)}</p>
${c.quote ? `<p style="font-size:15px;line-height:1.6;color:#111827">„${esc(c.quote)}“</p>` : ""}
${rows ? `<table style="width:100%;border-collapse:collapse">${rows}</table>` : ""}
${c.form ? `<form method="post" style="margin-top:20px"><input type="hidden" name="token" value="${esc(c.form.token)}"><button type="submit" style="${button(c.form.filled)}">${esc(c.form.label)}</button></form>` : ""}
${c.link ? `<a href="${esc(c.link.url)}" style="${button(false)};margin-top:12px">${esc(c.link.label)}</a>` : ""}
</main></body></html>`;
}

function purchaseRows(v: ApprovalView): [string, string][] {
  return [
    ["პროდუქტი", v.product_name],
    ["მაღაზია", v.shop_name],
    ["ჯამი, მიტანით", formatGel(v.total)],
  ];
}

function orderRows(v: OrderView): [string, string][] {
  const d = new Date(v.deadline);
  const deadline = Number.isNaN(d.getTime())
    ? v.deadline
    : d.toLocaleDateString("en-GB", { timeZone: "Asia/Tbilisi" }).replace(/\//g, ".");
  return [
    ["პროდუქტი", `${v.model}, ახალი`],
    ["მაქს. ჯამი, მიტანით", formatGel(v.max_total)],
    ["ვადა", deadline],
  ];
}

const PURCHASE_STATUS_KA: Record<ApprovalView["status"], string> = {
  pending: "ელოდება პასუხს",
  approved: "დადასტურებულია",
  rejected: "უარყოფილია",
  expired: "ვადა ამოიწურა",
};

const ORDER_STATUS_KA: Record<OrderView["status"], string> = {
  pending_confirmation: "დადასტურების მოლოდინში",
  active: "აქტიურია",
  paused: "შეჩერებულია",
  done: "დასრულებულია",
  cancelled: "გაუქმებულია",
};

function confirmCard(page: Extract<ActionPage, { kind: "confirm" }>): Card {
  const s = page.subject;
  if (s.type === "purchase") {
    const approve = page.action === "approve_purchase";
    return {
      dot: PURPLE,
      status: "საჭიროებს თანხმობას",
      title: approve ? `იყიდოს აგენტმა ${s.view.product_name}?` : `უარი ვთქვათ ${s.view.product_name}-ზე?`,
      body: approve
        ? "დადასტურების შემდეგ ფასს, მარაგს და მანდატს ხელახლა შევამოწმებთ და მხოლოდ მერე ჩამოიჭრება თანხა."
        : "შესყიდვა არ მოხდება და თანხა არ ჩამოიჭრება.",
      rows: purchaseRows(s.view),
      form: { token: page.token, label: approve ? "დადასტურება" : "უარყოფა", filled: approve },
    };
  }
  const confirm = page.action === "confirm_order";
  return {
    dot: PURPLE,
    status: confirm ? "ელოდება შენს დადასტურებას" : "ბრძანების გაუქმება",
    title: confirm ? "დაადასტურო ეს ბრძანება?" : "გავაუქმოთ ეს ბრძანება?",
    body: confirm
      ? "დადასტურების შემდეგ აგენტი ამ პირობით იყიდის, თუ ფასი ზღვარში მოხვდება."
      : "ბრძანება გაუქმდება და მისით აღარაფერი შეიძენება.",
    quote: s.view.description,
    rows: orderRows(s.view),
    form: { token: page.token, label: confirm ? "ბრძანების დადასტურება" : "ბრძანების გაუქმება", filled: confirm },
  };
}

function doneCard(page: Extract<ActionPage, { kind: "done" }>): Card {
  const s = page.subject;
  if (s.type === "order") {
    const active = s.view.status === "active";
    return {
      dot: active ? BLUE : GREY,
      status: ORDER_STATUS_KA[s.view.status],
      title: active ? "ბრძანება დადასტურებულია" : "ბრძანება გაუქმდა",
      body: active
        ? "აგენტი ფასებს თვალს ადევნებს და იყიდის, როცა პირობა შესრულდება. შეძენისას ელფოსტას მიიღებ."
        : "ამ ბრძანებით აღარაფერი შეიძენება.",
      quote: s.view.description,
      rows: orderRows(s.view),
    };
  }
  const r = page.result!;
  if (r.decision === "approved") {
    return {
      dot: BLUE,
      status: "შეძენილია",
      title: s.view.product_name,
      body: "შენი თანხმობით შესყიდვა შესრულდა. ქვითარი ელფოსტაზე გამოგიგზავნეთ.",
      rows: [...purchaseRows(s.view).slice(0, 2), ["ჩამოიჭრა", formatGel(r.charged_total ?? s.view.total)]],
    };
  }
  const rejected = page.action === "reject_purchase";
  return {
    dot: ORANGE,
    status: rejected ? "უარყოფილია" : "შესყიდვა არ მოხდა",
    title: rejected ? "კარგი, არ ვყიდულობთ" : "ხელახალმა შემოწმებამ შესყიდვა შეაჩერა",
    body: r.message_ka ?? "თანხა არ ჩამოჭრილა.",
    rows: purchaseRows(s.view),
  };
}

/** HTML for a page. walletUrl is where "back to the wallet" goes. */
export function renderActionPage(page: ActionPage, walletUrl: string): { status: number; html: string } {
  const link = { label: "საფულეში დაბრუნება", url: walletUrl };
  switch (page.kind) {
    case "invalid": {
      const expired = page.status === 410;
      return {
        status: page.status,
        html: card({
          dot: ORANGE,
          status: expired ? "ბმულს ვადა გაუვიდა" : "ბმული არასწორია",
          title: expired ? "ეს ბმული აღარ მუშაობს" : "ბმული ვერ შემოწმდა",
          body: expired
            ? "ბმულები 24 საათში იწურება. ყველაფერი საფულეშიც შეგიძლია ნახო."
            : "ბმული დაზიანებულია ან ის, რასაც ეხება, აღარ არსებობს. შეამოწმე საფულეში.",
          link,
        }),
      };
    }
    case "confirm":
      return { status: 200, html: card({ ...confirmCard(page), link }) };
    case "done":
      return { status: 200, html: card({ ...doneCard(page), link }) };
    case "already": {
      const s = page.subject;
      return {
        status: 200,
        html: card({
          dot: GREY,
          status: s.type === "purchase" ? PURCHASE_STATUS_KA[s.view.status] : ORDER_STATUS_KA[s.view.status],
          title: s.type === "purchase" ? "ამ შესყიდვაზე პასუხი უკვე მიღებულია" : "ეს ბრძანება უკვე აღარ ელოდება პასუხს",
          body: "ბმულები ერთჯერადია. რა მოხდა, საფულეში ნახავ.",
          quote: s.type === "order" ? s.view.description : undefined,
          rows: s.type === "purchase" ? purchaseRows(s.view) : orderRows(s.view),
          link,
        }),
      };
    }
    case "error":
      return {
        status: 500,
        html: card({
          dot: ORANGE,
          status: "შეცდომა",
          title: "პასუხი ვერ ჩავწერეთ",
          body: "შედეგი ვერ დავადასტურეთ. შეამოწმე საფულეში, რა მოხდა, და საჭიროების შემთხვევაში სცადე ცოტა ხანში იგივე ბმულით.",
          link,
        }),
      };
  }
}
