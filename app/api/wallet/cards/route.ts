import { NextResponse } from "next/server";
import { z } from "zod";
import { getCaller, requireHuman } from "@/lib/auth";
import { listCards, removeCard, startCardSave } from "@/lib/wallet/cards";
import { badRequest, fromError, unauthorized } from "../http";

// Cards. Card tokens never reach the browser.
// GET: active cards. POST (human): the provider's card page. DELETE ?id= (human): remove a card.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ROUTE = "wallet/cards";

export async function GET(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    return NextResponse.json(await listCards(caller.userId));
  } catch (error) {
    return fromError(ROUTE, error);
  }
}

export async function POST(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    const forbidden = requireHuman(caller);
    if (forbidden) return forbidden;
    return NextResponse.json(await startCardSave(caller.userId));
  } catch (error) {
    return fromError(ROUTE, error);
  }
}

const deleteQuery = z.object({ id: z.string().min(1) });

export async function DELETE(req: Request) {
  const query = deleteQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return badRequest(query.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    const forbidden = requireHuman(caller);
    if (forbidden) return forbidden;
    await removeCard(caller.userId, query.data.id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return fromError(ROUTE, error);
  }
}
