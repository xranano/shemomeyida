import { NextResponse } from "next/server";
import { z } from "zod";
import { getCaller, requireHuman } from "@/lib/auth";
import { listActivity, MAX_LIMIT } from "@/lib/wallet/activity";
import { badRequest, fromError, unauthorized } from "../http";

// The live feed. GET ?since=&limit= → { events, now }. Send `now` back as `since` on the next poll.
// The wallet polls this; the agent has no feed tool, so MCP callers get 403.

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const ROUTE = "wallet/activity";
const NO_STORE = { "Cache-Control": "no-store" };

const query = z.object({
  since: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_LIMIT).optional(),
});

export async function GET(req: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return badRequest(parsed.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    const forbidden = requireHuman(caller);
    if (forbidden) return forbidden;
    const page = await listActivity(caller.userId, parsed.data);
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (error) {
    return fromError(ROUTE, error);
  }
}
