import { NextResponse } from "next/server";
import { getCaller, requireHuman } from "@/lib/auth";
import {
  createMandate,
  createMandateInput,
  listMandates,
  revokeMandate,
  revokeMandateInput,
} from "@/lib/wallet/mandates";
import { badRequest, fromError, readJson, unauthorized } from "../http";

// Mandates. GET: list (the active one with this month's spending).
// POST (human): sign a new one. PATCH (human) { id, status: 'revoked' }: revoke, pausing its orders.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ROUTE = "wallet/mandates";

export async function GET(req: Request) {
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    return NextResponse.json(await listMandates(caller.userId));
  } catch (error) {
    return fromError(ROUTE, error);
  }
}

export async function POST(req: Request) {
  const body = createMandateInput.safeParse(await readJson(req));
  if (!body.success) return badRequest(body.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    const forbidden = requireHuman(caller);
    if (forbidden) return forbidden;
    return NextResponse.json(await createMandate(caller.userId, body.data), { status: 201 });
  } catch (error) {
    return fromError(ROUTE, error);
  }
}

export async function PATCH(req: Request) {
  const body = revokeMandateInput.safeParse(await readJson(req));
  if (!body.success) return badRequest(body.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    const forbidden = requireHuman(caller);
    if (forbidden) return forbidden;
    return NextResponse.json(await revokeMandate(caller.userId, body.data.id));
  } catch (error) {
    return fromError(ROUTE, error);
  }
}
