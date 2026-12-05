import type { ReasonCode, Tetri } from "@/lib/contracts";
import { formatGel } from "@/lib/money";

// Nino (N5): the purchase emails, in Georgian. (No order-confirmation email:
// users confirm standing orders in the wallet.) Each returns subject, HTML and a
// plain-text version. Every inserted value is escaped: product names and the
// user's own words are not trusted HTML.

export type EmailKind = "purchase_made" | "purchase_denied" | "approval_needed";

export interface EmailMessage {
  kind: EmailKind;
  subject: string;
  html: string;
  text: string;
}

/** A short Georgian explanation for each gateway reason code. */
export const REASON_KA: Record<ReasonCode, string> = {
  over_limit: "თანხა აჭარბებს თქვენს მიერ დაშვებულ ლიმიტს.",
  wrong_product: "პროდუქტი არ ემთხვევა შეკვეთაში მითითებულ მოდელს ან მდგომარეობას.",
  shop_not_allowed: "ეს მაღაზია არ არის თქვენს დაშვებულ მაღაზიებში.",
  flagged_content: "პროდუქტის აღწერაში საეჭვო ინსტრუქცია აღმოჩნდა.",
  order_not_confirmed: "შეკვეთა ჯერ არ არის დადასტურებული.",
  order_expired: "შეკვეთის ვადა ამოიწურა.",
  out_of_stock: "პროდუქტი აღარ არის მარაგში.",
  payment_failed: "ბარათიდან თანხის ჩამოჭრა ვერ მოხერხდა.",
  mandate_inactive: "აქტიური მანდატი არ გაქვთ, ან მისი ვადა ამოიწურა.", // added by Ilo (I1)
  rate_limited: "ძალიან ბევრი მოთხოვნა ცოტა ხანში. სცადე ერთ წუთში.", // added by Ilo (I8)
};

// ------------------------------------------------------------------ layout

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString("ka-GE", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tbilisi" });
}

type Row = [label: string, value: string];

interface Button {
  label: string;
  url: string;
  color: string;
}

function layout(o: { title: string; intro: string; rows?: Row[]; note?: string; buttons?: Button[] }): string {
  const rows = (o.rows ?? [])
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#64748b">${esc(label)}</td>` +
        `<td style="padding:6px 0;font-weight:600;color:#0f172a">${esc(value)}</td></tr>`,
    )
    .join("");
  const buttons = (o.buttons ?? [])
    .map(
      (b) =>
        `<a href="${esc(b.url)}" style="display:inline-block;margin:0 8px 8px 0;padding:12px 22px;` +
        `border-radius:8px;background:${b.color};color:#ffffff;font-weight:700;text-decoration:none">${esc(b.label)}</a>`,
    )
    .join("");
  return `<!doctype html><html lang="ka"><body style="margin:0;background:#f1f5f9;font-family:Arial,'Noto Sans Georgian',sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;padding:28px">
<tr><td style="font-size:14px;font-weight:700;color:#4f46e5;padding-bottom:12px">შემომეყიდა</td></tr>
<tr><td style="font-size:22px;font-weight:700;color:#0f172a;padding-bottom:12px">${esc(o.title)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#334155;padding-bottom:16px">${esc(o.intro)}</td></tr>
${rows ? `<tr><td style="padding-bottom:16px"><table role="presentation" style="font-size:15px">${rows}</table></td></tr>` : ""}
${o.note ? `<tr><td style="font-size:14px;line-height:1.6;color:#334155;background:#f8fafc;border-radius:8px;padding:12px 14px">${esc(o.note)}</td></tr>` : ""}
${buttons ? `<tr><td style="padding-top:20px">${buttons}</td></tr>` : ""}
<tr><td style="font-size:12px;color:#94a3b8;padding-top:24px">ეს წერილი ავტომატურად გამოიგზავნა. თუ ეს ქმედება თქვენ არ წამოგიწყიათ, უბრალოდ უგულებელყავით.</td></tr>
</table></td></tr></table></body></html>`;
}

function plain(o: { title: string; intro: string; rows?: Row[]; note?: string; buttons?: Button[] }): string {
  return [
    o.title,
    "",
    o.intro,
    "",
    ...(o.rows ?? []).map(([l, v]) => `${l}: ${v}`),
    ...(o.note ? ["", o.note] : []),
    ...(o.buttons ?? []).flatMap((b) => ["", `${b.label}: ${b.url}`]),
  ].join("\n");
}

function build(kind: EmailKind, subject: string, parts: Parameters<typeof layout>[0]): EmailMessage {
  return { kind, subject, html: layout(parts), text: plain(parts) };
}

// --------------------------------------------------------------- templates

export interface PurchaseMadeInput {
  product_name: string;
  shop_name: string;
  total: Tetri;
  order_description?: string | null; // set when a standing order bought it
  at?: string;
}

export function purchaseMade(o: PurchaseMadeInput): EmailMessage {
  return build("purchase_made", `ნაყიდია: ${o.product_name}`, {
    title: "შესყიდვა შესრულდა ✓",
    intro: o.order_description
      ? "თქვენი მუდმივი შეკვეთის პირობა შესრულდა და პროდუქტი შეძენილია."
      : "აგენტმა თქვენი თხოვნით პროდუქტი შეიძინა.",
    rows: [
      ["პროდუქტი", o.product_name],
      ["მაღაზია", o.shop_name],
      ["ჩამოჭრილი თანხა", formatGel(o.total)],
      ...(o.order_description ? ([["შეკვეთა", o.order_description]] as Row[]) : []),
      ...(o.at ? ([["დრო", formatDate(o.at)]] as Row[]) : []),
    ],
  });
}

export interface PurchaseDeniedInput {
  product_name: string;
  shop_name: string;
  total: Tetri | null;
  reason: ReasonCode;
  message_ka?: string | null; // the gateway's own sentence, if any
}

export function purchaseDenied(o: PurchaseDeniedInput): EmailMessage {
  return build("purchase_denied", `შესყიდვა უარყოფილია: ${o.product_name}`, {
    title: "შესყიდვა უარყოფილია",
    intro: "უსაფრთხოების შემოწმებამ ეს შესყიდვა შეაჩერა. თანხა არ ჩამოჭრილა.",
    rows: [
      ["პროდუქტი", o.product_name],
      ["მაღაზია", o.shop_name],
      ...(o.total !== null ? ([["თანხა", formatGel(o.total)]] as Row[]) : []),
    ],
    note: `მიზეზი: ${o.message_ka || REASON_KA[o.reason]}`,
  });
}

export interface ApprovalNeededInput {
  product_name: string;
  shop_name: string;
  total: Tetri;
  reason: ReasonCode;
  message_ka?: string | null;
  approve_url: string;
  reject_url: string;
}

/** Outside the standing order but inside the mandate (I4): the user decides. */
export function approvalNeeded(o: ApprovalNeededInput): EmailMessage {
  return build("approval_needed", `საჭიროა თქვენი თანხმობა: ${o.product_name}`, {
    title: "საჭიროა თქვენი თანხმობა",
    intro: "ეს შესყიდვა თქვენი შეკვეთის პირობებს სცდება, ამიტომ თქვენს გადაწყვეტილებას ველოდებით.",
    rows: [
      ["პროდუქტი", o.product_name],
      ["მაღაზია", o.shop_name],
      ["თანხა მიწოდებით", formatGel(o.total)],
    ],
    note: `რატომ: ${o.message_ka || REASON_KA[o.reason]}`,
    buttons: [
      { label: "დათანხმება", url: o.approve_url, color: "#16a34a" },
      { label: "უარყოფა", url: o.reject_url, color: "#dc2626" },
    ],
  });
}
