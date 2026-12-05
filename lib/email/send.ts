import { mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import nodemailer, { type Transporter } from "nodemailer";
import type { EmailMessage } from "./templates";

// Nino (N5): send email through Gmail with an app password
// (GMAIL_USER, GMAIL_APP_PASSWORD). Without them nothing is sent: the message
// is saved as an .html file in the system temp folder (a "dry run"), so the
// rest of the app works before the Gmail account is set up.
//
// sendEmail never throws: a failed email must not fail a purchase. Check `ok`.

export type SendResult =
  | { ok: true; mode: "gmail"; messageId: string }
  | { ok: true; mode: "dry_run"; file: string }
  | { ok: false; error: string };

let transport: Transporter | null = null;

function gmail(): Transporter | null {
  const user = process.env.GMAIL_USER;
  // Google shows app passwords as "abcd efgh ijkl mnop"; accept them with spaces.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  if (!user || !pass) return null;
  transport ??= nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  return transport;
}

export function emailConfigured(): boolean {
  return Boolean(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD);
}

export async function sendEmail(to: string, message: EmailMessage): Promise<SendResult> {
  try {
    const t = gmail();
    if (!t) return dryRun(to, message);
    const info = await t.sendMail({
      from: { name: "შემომეყიდა", address: process.env.GMAIL_USER! },
      to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { ok: true, mode: "gmail", messageId: info.messageId };
  } catch (error) {
    const text = error instanceof Error ? error.message : "unknown error";
    console.error(`email to ${to} failed: ${text}`);
    return { ok: false, error: text };
  }
}

function dryRun(to: string, message: EmailMessage): SendResult {
  const dir = join(tmpdir(), "shemomeyida-emails");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${Date.now()}-${message.kind}.html`);
  writeFileSync(file, `<!-- to: ${to} | subject: ${message.subject} -->\n${message.html}`);
  console.log(`[email dry run] to ${to}: "${message.subject}" -> ${file}`);
  return { ok: true, mode: "dry_run", file };
}
