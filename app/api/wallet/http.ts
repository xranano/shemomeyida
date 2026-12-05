import { NextResponse } from "next/server";
import type { z } from "zod";
import { MESSAGES_KA, WalletError } from "@/lib/wallet/errors";

// Shared response helpers for the wallet routes. Error bodies carry the code and a Georgian
// message (message_ka), never tokens or stack traces.

export function unauthorized(): NextResponse {
  return NextResponse.json({ error: "unauthorized", message_ka: MESSAGES_KA.unauthorized }, { status: 401 });
}

export function badRequest(issues?: z.core.$ZodIssue[]): NextResponse {
  return NextResponse.json(
    { error: "bad_request", message_ka: MESSAGES_KA.bad_request, issues: issues ?? [] },
    { status: 400 },
  );
}

/** The JSON body, or undefined when it isn't JSON. */
export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

/** WalletError → its code and status; anything else → 500, logged without details that could hold secrets. */
export function fromError(route: string, error: unknown): NextResponse {
  if (error instanceof WalletError) {
    return NextResponse.json(
      { error: error.code, message_ka: error.message_ka, ...error.details },
      { status: error.status },
    );
  }
  console.error(`[${route}] failed`, error instanceof Error ? error.message : "unknown");
  return NextResponse.json({ error: "internal", message_ka: MESSAGES_KA.internal }, { status: 500 });
}
