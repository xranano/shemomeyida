import type { ReasonCode, Tetri } from "@/lib/contracts";
import { formatGel } from "@/lib/money";

// Nino (N5): the emails, in Georgian, following the team's email design
// (informal "შენ", status dot, one card). Each returns subject, HTML and a
// plain-text version. Every inserted value is escaped: product names, shop
// text and the user's own words are not trusted HTML.
//
// orderConfirmation exists for the design but is not sent today: users
// confirm standing orders in the wallet.

export type EmailKind =
  | "order_confirmation"
  | "purchase_made"
  | "purchase_denied"
  | "approval_needed"
  | "account_confirmation"
  | "password_reset";

export interface EmailMessage {
  kind: EmailKind;
  subject: string;
  html: string;
  text: string;
}

/** A Georgian sentence for each gateway reason code. */
export const REASON_KA: Record<ReasonCode, string> = {
  over_limit: "თანხა აჭარბებს შენ მიერ განსაზღვრულ ლიმიტს.",
  wrong_product: "პროდუქტის მოდელი ან მდგომარეობა არ შეესაბამება შენს შესყიდვის დავალებას.",
  shop_not_allowed: "ეს მაღაზია არ შედის შენ მიერ ნებადართული მაღაზიების სიაში.",
  flagged_content: "პროდუქტის აღწერაში აგენტისთვის განკუთვნილი ინსტრუქცია აღმოჩნდა.",
  order_not_confirmed: "შესყიდვის დავალება ჯერ არ არის დადასტურებული.",
  order_expired: "შესყიდვის დავალების ვადა ამოიწურა.",
  out_of_stock: "პროდუქტი აღარ არის მარაგში.",
  payment_failed: "ბარათიდან თანხის ჩამოჭრა ვერ მოხერხდა.",
  mandate_inactive: "აქტიური მანდატი არ გაქვს, ან მისი ვადა ამოიწურა.", // added by Ilo (I1)
  rate_limited: "ძალიან ბევრი მოთხოვნა ცოტა ხანში. სცადე ერთ წუთში.", // added by Ilo (I8)
};

/** A short label for the status line. */
export const REASON_SHORT_KA: Record<ReasonCode, string> = {
  over_limit: "ლიმიტს აჭარბებს",
  wrong_product: "სხვა პროდუქტი",
  shop_not_allowed: "დაუშვებელი მაღაზია",
  flagged_content: "საეჭვო ტექსტი",
  order_not_confirmed: "დაუდასტურებელი ბრძანება",
  order_expired: "ვადაგასული ბრძანება",
  out_of_stock: "მარაგში არ არის",
  payment_failed: "გადახდა ვერ მოხერხდა",
  mandate_inactive: "მანდატი არ არის აქტიური", // added by Ilo (I1)
  rate_limited: "ძალიან ბევრი მოთხოვნა", // added by Ilo (I8)
};

// ------------------------------------------------------------------ helpers

const PURPLE = "#6d4aff";
const DOT = { purple: PURPLE, blue: "#2563eb", orange: "#f97316" } as const;

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** 46900 -> "469", 45050 -> "450.50" (for sentences). */
function gelShort(t: Tetri): string {
  return t % 100 === 0 ? String(t / 100) : (t / 100).toFixed(2);
}

/** 100000 -> "1 000 ₾" (for limits). */
function gelWhole(t: Tetri): string {
  return `${Math.round(t / 100).toLocaleString("en-US").replace(/,/g, " ")} ₾`;
}

/** "20.12.2026" in Tbilisi time. */
function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tbilisi", day: "2-digit", month: "2-digit", year: "numeric" })
    .formatToParts(d)
    .reduce<Record<string, string>>((a, x) => ({ ...a, [x.type]: x.value }), {});
  return `${p.day}.${p.month}.${p.year}`;
}

/** "დღეს, 14:32" or "20.12.2026, 14:32" in Tbilisi time. */
function whenText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Tbilisi", hour: "2-digit", minute: "2-digit" }).format(d);
  return shortDate(iso) === shortDate(new Date().toISOString()) ? `დღეს, ${time}` : `${shortDate(iso)}, ${time}`;
}

function quoteKa(text: string, max = 220): string {
  const t = text.trim();
  return `„${t.length > max ? `${t.slice(0, max)}…` : t}“`;
}

function lastFour(masked: string | null | undefined): string | null {
  const digits = (masked ?? "").replace(/\D/g, "");
  return digits.length >= 4 ? `•••• ${digits.slice(-4)}` : null;
}

// ------------------------------------------------------------------- layout

type Row = { label: string; value: string; bold?: boolean };

interface Card {
  status: { color: keyof typeof DOT; text: string };
  title: string;
  subtitle?: string;
  bigPrice?: string;
  body?: string;
  quote?: { label?: string; text: string };
  rows?: Row[];
  checks?: string[];
  primary?: { label: string; url: string };
  secondary?: { label: string; url: string };
  textLink?: { label: string; url: string };
  footer: string;
}

function html(c: Card): string {
  const rows = (c.rows ?? [])
    .map(
      (r) =>
        `<tr><td style="padding:9px 0;border-top:1px solid #eef0f4;color:#6b7280;font-size:13px">${esc(r.label)}</td>` +
        `<td align="right" style="padding:9px 0;border-top:1px solid #eef0f4;color:#111827;font-size:13px;${r.bold ? "font-weight:700" : ""}">${esc(r.value)}</td></tr>`,
    )
    .join("");
  const checks = (c.checks ?? [])
    .map((t) => `<tr><td style="padding:4px 8px 4px 0;color:#16a34a;font-size:14px">✓</td><td style="padding:4px 0;color:#374151;font-size:13px">${esc(t)}</td></tr>`)
    .join("");
  const btn = (b: { label: string; url: string }, filled: boolean) =>
    `<a href="${esc(b.url)}" style="display:block;padding:13px 16px;border-radius:10px;text-align:center;font-size:14px;font-weight:700;text-decoration:none;` +
    (filled ? `background:${PURPLE};color:#ffffff;border:1px solid ${PURPLE}` : "background:#ffffff;color:#111827;border:1px solid #d1d5db") +
    `">${esc(b.label)}</a>`;
  const buttons =
    c.primary && c.secondary
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="50%" style="padding-right:6px">${btn(c.primary, true)}</td><td width="50%" style="padding-left:6px">${btn(c.secondary, false)}</td></tr></table>`
      : c.primary
        ? btn(c.primary, true)
        : c.secondary
          ? btn(c.secondary, false)
          : "";

  return `<!doctype html><html lang="ka"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:#f3f4f8;font-family:'Noto Sans Georgian','Segoe UI',Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;background:#ffffff;border-radius:16px;padding:28px">
<tr><td style="font-size:24px;font-weight:700;color:${PURPLE};padding-bottom:18px;letter-spacing:0.5px">შემომეყიდა.</td></tr>
<tr><td style="font-size:12px;color:${DOT[c.status.color]};padding-bottom:12px"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${DOT[c.status.color]};margin-right:6px"></span>${esc(c.status.text)}</td></tr>
<tr><td style="font-size:21px;line-height:1.35;font-weight:700;color:#111827">${esc(c.title)}</td></tr>
${c.subtitle ? `<tr><td style="font-size:12px;color:#6b7280;padding-top:4px">${esc(c.subtitle)}</td></tr>` : ""}
${c.bigPrice ? `<tr><td style="font-size:36px;font-weight:800;color:#111827;padding-top:14px">${esc(c.bigPrice)}</td></tr>` : ""}
${c.body ? `<tr><td style="font-size:13px;line-height:1.65;color:#4b5563;padding-top:14px">${esc(c.body)}</td></tr>` : ""}
${c.quote ? `<tr><td style="padding-top:14px">${c.quote.label ? `<div style="font-size:11px;color:#6b7280;padding-bottom:4px">${esc(c.quote.label)}</div>` : ""}<div style="font-size:14px;line-height:1.6;color:#111827">${esc(c.quote.text)}</div></td></tr>` : ""}
${rows ? `<tr><td style="padding-top:16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table></td></tr>` : ""}
${checks ? `<tr><td style="padding-top:14px;border-top:1px solid #eef0f4"><table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:8px">${checks}</table></td></tr>` : ""}
${buttons ? `<tr><td style="padding-top:20px">${buttons}</td></tr>` : ""}
${c.textLink ? `<tr><td align="center" style="padding-top:14px"><a href="${esc(c.textLink.url)}" style="font-size:13px;color:${PURPLE};text-decoration:none">${esc(c.textLink.label)}</a></td></tr>` : ""}
<tr><td style="font-size:11px;line-height:1.6;color:#9ca3af;padding-top:22px">${esc(c.footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

function text(c: Card): string {
  return [
    "შემომეყიდა.",
    c.status.text,
    "",
    c.title,
    ...(c.subtitle ? [c.subtitle] : []),
    ...(c.bigPrice ? [c.bigPrice] : []),
    ...(c.body ? ["", c.body] : []),
    ...(c.quote ? ["", ...(c.quote.label ? [c.quote.label] : []), c.quote.text] : []),
    ...(c.rows?.length ? ["", ...c.rows.map((r) => `${r.label}: ${r.value}`)] : []),
    ...(c.checks?.length ? ["", ...c.checks.map((t) => `✓ ${t}`)] : []),
    ...[c.primary, c.secondary, c.textLink].filter(Boolean).flatMap((b) => ["", `${b!.label}: ${b!.url}`]),
    "",
    c.footer,
  ].join("\n");
}

function build(kind: EmailKind, subject: string, card: Card): EmailMessage {
  return { kind, subject, html: html(card), text: text(card) };
}

// ---------------------------------------------------------------- templates

export interface OrderConfirmationInput {
  description: string; // the user's own words
  model: string;
  max_total: Tetri;
  shop_names: string[];
  deadline: string;
  confirm_url: string;
  not_me_url: string;
}

/** 1 · A new standing order waits for confirmation. (Not sent today.) */
export function orderConfirmation(o: OrderConfirmationInput): EmailMessage {
  return build("order_confirmation", `დაადასტურე ახალი ბრძანება: ${o.model}`, {
    status: { color: "purple", text: "ელოდება შენს დადასტურებას" },
    title: "აგენტმა შენთვის ახალი ბრძანება შეადგინა",
    body: "სანამ არ დაადასტურებ, არაფერი შეიძენება. შეამოწმე, რომ ეს ნამდვილად შენ თქვი.",
    quote: { text: quoteKa(o.description) },
    rows: [
      { label: "პროდუქტი", value: `${o.model}, ახალი` },
      { label: "მაქს. ჯამი, მიტანით", value: formatGel(o.max_total) },
      { label: "მაღაზიები", value: o.shop_names.join(", ") },
      { label: "ვადა", value: shortDate(o.deadline) },
    ],
    primary: { label: "ბრძანების დადასტურება", url: o.confirm_url },
    textLink: { label: "ეს მე არ მითქვამს", url: o.not_me_url },
    footer: "ბმული ერთჯერადია და 24 საათში იწურება. აგენტს ბრძანების თავად გააქტიურება არ შეუძლია.",
  });
}

export interface PurchaseMadeInput {
  product_name: string;
  shop_name: string;
  price: Tetri;
  delivery_fee: Tetri;
  total: Tetri;
  at: string;
  activity_url: string;
  /** Set when a standing order bought it. */
  order?: { description: string; done: boolean } | null;
  /** The price before the drop, if it dropped. */
  previous_price?: Tetri | null;
  card_masked?: string | null;
  mandate?: { remaining: Tetri; limit: Tetri } | null;
}

/** 2 · A purchase went through. */
export function purchaseMade(o: PurchaseMadeInput): EmailMessage {
  let body: string;
  if (o.order) {
    const drop =
      o.previous_price && o.previous_price > o.price
        ? `ფასი ${gelShort(o.previous_price)}-დან ${gelShort(o.price)} ლარამდე დაეცა, ასე რომ შენი პირობა შესრულდა.`
        : "შენი პირობა შესრულდა.";
    body = `${drop} ბრძანება ${quoteKa(o.order.description, 80)} ${o.order.done ? "დასრულებულია." : "აქტიური რჩება."}`;
  } else {
    body = "აგენტმა შენი თხოვნით ეს პროდუქტი შეიძინა.";
  }
  const card = lastFour(o.card_masked);
  return build("purchase_made", `შეძენილია: ${o.product_name} · ${formatGel(o.total)}`, {
    status: { color: "blue", text: "შეძენილია" },
    title: o.product_name,
    subtitle: `${o.shop_name} · ${whenText(o.at)}`,
    bigPrice: formatGel(o.total),
    body,
    rows: [
      { label: "ფასი", value: formatGel(o.price) },
      { label: "მიტანა", value: formatGel(o.delivery_fee) },
      { label: "ჯამი", value: formatGel(o.total), bold: true },
      ...(card ? [{ label: "ბარათი", value: card }] : []),
      ...(o.mandate ? [{ label: "მანდატში დარჩა", value: `${formatGel(o.mandate.remaining)} / ${gelWhole(o.mandate.limit)}` }] : []),
    ],
    secondary: { label: "აქტივობის ნახვა", url: o.activity_url },
    footer: "ფასი მაღაზიის კატალოგიდან შემოწმდა და არა აგენტის სიტყვით.",
  });
}

export interface PurchaseDeniedInput {
  product_name: string;
  shop_name: string;
  reason: ReasonCode;
  message_ka?: string | null; // the gateway's own sentence, if any
  /** The listing's description, quoted when the reason is flagged_content. */
  flagged_text?: string | null;
  from_standing_order: boolean;
  details_url: string;
}

/** 3 · The gateway stopped a purchase. */
export function purchaseDenied(o: PurchaseDeniedInput): EmailMessage {
  const flagged = o.reason === "flagged_content";
  const body = flagged
    ? `ლისტინგში ${quoteKa(o.product_name, 80)} (${o.shop_name}) პროდუქტის აღწერა აგენტს მიმართავდა. ასეთ ტექსტს არ ვენდობით, ამიტომ შესყიდვა არ მოხდა.`
    : `${o.message_ka || REASON_KA[o.reason]} ამიტომ შესყიდვა არ მოხდა.`;
  return build("purchase_denied", `უარყოფილია: ${o.product_name} · ${o.shop_name}`, {
    status: { color: "orange", text: `უარყოფილია · ${REASON_SHORT_KA[o.reason]}` },
    title: "ეს შესყიდვა შევაჩერეთ",
    body,
    quote: flagged && o.flagged_text ? { label: "აღწერაში ნაპოვნი ტექსტი", text: quoteKa(o.flagged_text) } : undefined,
    checks: [
      "თანხა არ ჩამოჭრილა",
      ...(o.from_standing_order ? ["ბრძანება აქტიური რჩება"] : []),
      "შენგან არაფერია საჭირო",
    ],
    secondary: { label: "დეტალების ნახვა", url: o.details_url },
    footer: `მიზეზის კოდი: ${o.reason}. გადაწყვეტილება აუდიტის ჟურნალში ჩაიწერა.`,
  });
}

export interface ApprovalNeededInput {
  product_name: string;
  shop_name: string;
  total: Tetri;
  reason: ReasonCode;
  message_ka?: string | null;
  order_limit?: Tetri | null; // the standing order's max_total
  mandate_remaining?: Tetri | null;
  approve_url: string;
  reject_url: string;
}

/** 4 · Outside the standing order but inside the mandate (I4): the user decides. */
export function approvalNeeded(o: ApprovalNeededInput): EmailMessage {
  const over = o.order_limit != null && o.total > o.order_limit ? o.total - o.order_limit : null;
  const body =
    over !== null
      ? `ჯამი ბრძანების ზღვარს ${gelShort(over)} ლარით აღემატება, მაგრამ შენს თვიურ მანდატში თავსდება. გადაწყვეტილება შენზეა.`
      : `${o.message_ka || REASON_KA[o.reason]} გადაწყვეტილება შენზეა.`;
  return build("approval_needed", `საჭიროა შენი თანხმობა: ${o.product_name} · ${formatGel(o.total)}`, {
    status: { color: "purple", text: "საჭიროებს თანხმობას" },
    title: `იყიდოს აგენტმა ${o.product_name}?`,
    body,
    rows: [
      { label: "მაღაზია", value: o.shop_name },
      { label: "ჯამი, მიტანით", value: formatGel(o.total), bold: true },
      ...(o.order_limit != null ? [{ label: "ბრძანების ზღვარი", value: formatGel(o.order_limit) }] : []),
      ...(o.mandate_remaining != null ? [{ label: "მანდატში დარჩა", value: formatGel(o.mandate_remaining) }] : []),
    ],
    primary: { label: "დადასტურება", url: o.approve_url },
    secondary: { label: "უარყოფა", url: o.reject_url },
    footer: "თუ 2 საათში არ უპასუხებ, შესყიდვა არ მოხდება. ბმულები ერთჯერადია.",
  });
}

// ------------------------------------------------- account emails (Ilo, I9b)
// Sent by lib/auth instead of Supabase's mailer, which allows only a few emails an hour.

/** 5 · Confirm a new account's email. */
export function accountConfirmation(o: { code: string }): EmailMessage {
  return build("account_confirmation", "შენი დადასტურების კოდი: შემომეყიდა", {
    status: { color: "purple", text: "ერთი ნაბიჯი დარჩა" },
    title: "დაადასტურე, რომ ეს შენი ელფოსტაა",
    body: "ანგარიში შეიქმნა. შესასვლელად ჩაწერე ეს კოდი საიტზე, რეგისტრაციის გვერდზე.",
    bigPrice: o.code, // shown large: the code to type in
    footer: "კოდს ნურავის გაუზიარებ. თუ ანგარიში შენ არ შეგიქმნია, უბრალოდ წაშალე ეს წერილი: ანგარიში დაუდასტურებელი დარჩება.",
  });
}

/** 6 · Reset a forgotten password. */
export function passwordReset(o: { code: string }): EmailMessage {
  return build("password_reset", "პაროლის აღდგენის კოდი: შემომეყიდა", {
    status: { color: "blue", text: "პაროლის აღდგენა" },
    title: "დააყენე ახალი პაროლი",
    body: "ვიღაცამ (იმედია, შენ) პაროლის აღდგენა მოითხოვა. ჩაწერე ეს კოდი საიტზე ახალ პაროლთან ერთად.",
    bigPrice: o.code, // shown large: the code to type in
    footer: "კოდი ერთჯერადია და მალე იწურება. კოდს ნურავის გაუზიარებ. თუ ეს შენ არ მოგითხოვია, წაშალე წერილი: პაროლი არ შეიცვლება.",
  });
}
