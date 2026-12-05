import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { hashSecret } from "@/lib/mcp/auth";
import { MESSAGES_KA } from "@/lib/wallet/errors";

// Works out which user a wallet request is for, and through what.
// session: a signed-in human (Supabase access token in `Authorization: Bearer`).
// mcp:     the agent (`x-mcp-secret`). It has fewer powers; see requireHuman().
// demo:    ALLOW_DEMO_USER=1 in development only, so screens work before sign-in does.

export type Caller = { userId: string; via: "session" | "mcp" | "demo" };

const DEMO_USER_ID = "user-demo";
const UNIQUE_VIOLATION = "23505";

const userRow = z.object({ id: z.string(), auth_user_id: z.string().nullable() });

/**
 * The caller of this request, or null (the route answers 401).
 * An x-mcp-secret header always makes the caller the agent, even next to a session token:
 * when in doubt, the caller gets the smaller set of powers.
 */
export async function getCaller(
  req: Request,
  deps: { db: () => SupabaseClient } = { db },
): Promise<Caller | null> {
  const secret = req.headers.get("x-mcp-secret")?.trim();
  if (secret) {
    const userId = await getUserBySecret(secret, deps);
    return userId ? { userId, via: "mcp" } : null;
  }

  const header = req.headers.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) {
    const token = header.slice(7).trim();
    const userId = token ? await getUserBySession(token, deps) : null;
    return userId ? { userId, via: "session" } : null;
  }

  if (demoAllowed()) return { userId: DEMO_USER_ID, via: "demo" };
  return null;
}

/** 403 for the agent on a human-only action; null when the caller may go on. */
export function requireHuman(caller: Caller): NextResponse | null {
  if (caller.via !== "mcp") return null;
  return NextResponse.json({ error: "forbidden", message_ka: MESSAGES_KA.forbidden }, { status: 403 });
}

/** The user whose users.mcp_secret_hash matches this secret, or null. Never logs the secret. */
export async function getUserBySecret(
  secret: string,
  deps: { db: () => SupabaseClient } = { db },
): Promise<string | null> {
  const { data, error } = await deps
    .db()
    .from("users")
    .select("id")
    .eq("mcp_secret_hash", hashSecret(secret))
    .maybeSingle();
  if (error) throw new Error(`user lookup by secret failed (${error.code})`);
  return data ? z.object({ id: z.string() }).parse(data).id : null;
}

function demoAllowed(): boolean {
  return process.env.ALLOW_DEMO_USER === "1" && process.env.VERCEL_ENV !== "production";
}

async function getUserBySession(
  token: string,
  deps: { db: () => SupabaseClient },
): Promise<string | null> {
  const client = deps.db();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  const authUserId = data.user.id;
  const email = data.user.email;

  const byAuth = await findUser(client, "auth_user_id", authUserId);
  if (byAuth) return byAuth.id;
  if (!email) return null;

  const byEmail = await findUser(client, "email", email);
  if (byEmail) {
    // A row already linked to another sign-in is not this person's.
    if (byEmail.auth_user_id && byEmail.auth_user_id !== authUserId) return null;
    const { error: linkError } = await client
      .from("users")
      .update({ auth_user_id: authUserId })
      .eq("id", byEmail.id)
      .is("auth_user_id", null);
    if (linkError) throw new Error(`linking the sign-in failed (${linkError.code})`);
    return byEmail.id;
  }

  const { data: created, error: createError } = await client
    .from("users")
    .insert({ email, auth_user_id: authUserId })
    .select("id")
    .single();
  if (createError?.code === UNIQUE_VIOLATION) {
    // A parallel request created the row first.
    return (await findUser(client, "auth_user_id", authUserId))?.id ?? null;
  }
  if (createError || !created) throw new Error(`creating the user failed (${createError?.code ?? "no row"})`);
  return z.object({ id: z.string() }).parse(created).id;
}

async function findUser(
  client: SupabaseClient,
  column: "auth_user_id" | "email",
  value: string,
): Promise<z.infer<typeof userRow> | null> {
  const { data, error } = await client
    .from("users")
    .select("id, auth_user_id")
    .eq(column, value)
    .maybeSingle();
  if (error) throw new Error(`user lookup failed (${error.code})`);
  return data ? userRow.parse(data) : null;
}
