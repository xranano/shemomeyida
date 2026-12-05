import { NextResponse } from "next/server";
import { z } from "zod";
import { getCaller } from "@/lib/auth";
import {
  createOrder,
  createOrderInput,
  listOrders,
  orderStatus,
  transitionInput,
  transitionOrder,
} from "@/lib/wallet/orders";
import { badRequest, fromError, readJson, unauthorized } from "../http";

// Standing orders. GET ?status=: list, newest first. POST (agent or human): create as
// pending_confirmation. PATCH { id, action }: confirm/resume are human-only, pause/cancel anyone.
// transitionOrder() enforces who may do what, so this route only says who is asking.

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ROUTE = "wallet/orders";

const listQuery = z.object({ status: orderStatus.optional() });

export async function GET(req: Request) {
  const query = listQuery.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!query.success) return badRequest(query.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    return NextResponse.json(await listOrders(caller.userId, query.data.status));
  } catch (error) {
    return fromError(ROUTE, error);
  }
}

export async function POST(req: Request) {
  const body = createOrderInput.safeParse(await readJson(req));
  if (!body.success) return badRequest(body.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    return NextResponse.json(await createOrder(caller.userId, body.data), { status: 201 });
  } catch (error) {
    return fromError(ROUTE, error);
  }
}

export async function PATCH(req: Request) {
  const body = transitionInput.safeParse(await readJson(req));
  if (!body.success) return badRequest(body.error.issues);
  try {
    const caller = await getCaller(req);
    if (!caller) return unauthorized();
    const by = caller.via === "mcp" ? "agent" : "human";
    return NextResponse.json(await transitionOrder(caller.userId, body.data.id, body.data.action, by));
  } catch (error) {
    return fromError(ROUTE, error);
  }
}
