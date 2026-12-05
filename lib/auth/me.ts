import type { MeResponse } from "@/lib/contracts";
import type { Principal } from "./currentUser";
import type { UserDirectory } from "./ports";

/** What GET /api/auth/me returns. Only flags: never card tokens, secrets or hashes. */
export async function buildMe(user: Principal, directory: UserDirectory): Promise<MeResponse> {
  const summary = await directory.summarize(user.userId);
  return {
    user_id: user.userId,
    email: user.email,
    has_card: summary.hasCard,
    has_active_mandate: summary.hasActiveMandate,
    has_mcp_secret: summary.hasMcpSecret,
  };
}
