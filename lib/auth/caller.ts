import { MESSAGES_KA } from "@/lib/wallet/errors";
import { getCurrentUser, type CurrentUserDeps } from "./currentUser";
import type { McpSecretLookup } from "./ports";

/**
 * Who a wallet request is for, and through what.
 * session: a signed-in human (Supabase access token in `Authorization: Bearer`).
 * mcp:     the chat agent (`x-mcp-secret`). It has fewer powers; see requireHuman().
 */
export type Caller = { userId: string; via: "session" | "mcp" };

export interface CallerDeps extends CurrentUserDeps {
  secrets: McpSecretLookup;
}

export async function resolveCaller(request: Request, deps: CallerDeps): Promise<Caller | null> {
  const secret = request.headers.get("x-mcp-secret")?.trim();
  if (secret) {
    const userId = await deps.secrets.findUserIdByMcpSecret(secret);
    return userId ? { userId, via: "mcp" } : null;
  }

  const user = await getCurrentUser(request, deps);
  return user ? { userId: user.userId, via: "session" } : null;
}

/** 403 for the agent on a human-only action; null when the caller may go on. */
export function requireHuman(caller: Caller): Response | null {
  if (caller.via !== "mcp") return null;
  return Response.json({ error: "forbidden", message_ka: MESSAGES_KA.forbidden }, { status: 403 });
}
