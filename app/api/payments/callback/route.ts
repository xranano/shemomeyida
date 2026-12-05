import { NextResponse } from "next/server";
import { z } from "zod";
import { getPaymentProvider } from "@/lib/payments/adapter";
import { completeCardSave } from "@/lib/wallet/cards";

// Card-save callbacks (U2).
// POST: the provider's server callback, or the browser returning with ?return=1.
// GET ?mock=1&user=<id>[&outcome=approve|decline]: the mock card-save flow (never when PAYMENT_PROVIDER=flitt).
//   outcome=decline saves a card that every mock charge declines. No card number goes in the URL.
// Never log the body: it carries the card token.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function toSetup(req: Request, card?: "saved" | "failed"): NextResponse {
  const url = new URL("/setup", req.url);
  if (card) url.searchParams.set("card", card);
  return NextResponse.redirect(url, 303);
}

async function readBody(req: Request): Promise<unknown> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return req.json();
  if (type.includes("application/x-www-form-urlencoded") || type.includes("multipart/form-data")) {
    const form = await req.formData();
    const fields: Record<string, string> = {};
    for (const [key, value] of form) if (typeof value === "string") fields[key] = value;
    return fields;
  }
  return null;
}

const mockQuery = z.object({
  mock: z.literal("1"),
  user: z.string().min(1),
  outcome: z.enum(["approve", "decline"]).optional(),
});

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  // The browser may come back with a GET; the server callback does the saving.
  if (params.get("return") === "1") return toSetup(req);

  if (getPaymentProvider() === "flitt") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const query = mockQuery.safeParse(Object.fromEntries(params));
  if (!query.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  try {
    const outcome = await completeCardSave({ userId: query.data.user, outcome: query.data.outcome });
    return toSetup(req, outcome === "saved" ? "saved" : "failed");
  } catch (error) {
    console.error("[payments/callback] mock save failed", error instanceof Error ? error.message : "unknown");
    return toSetup(req, "failed");
  }
}

export async function POST(req: Request) {
  const fromBrowser = new URL(req.url).searchParams.get("return") === "1";

  let body: unknown;
  try {
    body = await readBody(req);
  } catch {
    body = null;
  }
  if (body === null) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  try {
    const outcome = await completeCardSave(body);
    if (outcome === "rejected") return NextResponse.json({ error: "bad_request" }, { status: 400 });
    if (fromBrowser) return toSetup(req, outcome === "saved" ? "saved" : "failed");
    // A declined save is still a genuine callback: answer 200 so the provider stops retrying.
    return new NextResponse("OK", { status: 200 });
  } catch (error) {
    console.error("[payments/callback] save failed", error instanceof Error ? error.message : "unknown");
    if (fromBrowser) return toSetup(req, "failed");
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}
