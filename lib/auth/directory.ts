import type { SupabaseClient } from "@supabase/supabase-js";
import { db } from "@/lib/db";
import { hashSecret } from "@/lib/mcp/auth";
import { AuthUnavailableError, type McpSecretLookup, type UserDirectory } from "./ports";

/** UserDirectory backed by our own tables through the service key (lib/db.ts). */
export function dbUserDirectory(client: SupabaseClient = db()): UserDirectory & McpSecretLookup {
  return {
    async findByAuthUserId(authUserId) {
      const { data, error } = await client
        .from("users")
        .select("id, email")
        .eq("auth_user_id", authUserId)
        .maybeSingle();
      if (error) throw new AuthUnavailableError(`users lookup failed (${error.code})`);
      return data ? { userId: data.id, email: data.email } : null;
    },

    async findUserIdByMcpSecret(secret) {
      // Look up by hash only. Never log the secret or its hash.
      const { data, error } = await client
        .from("users")
        .select("id")
        .eq("mcp_secret_hash", hashSecret(secret))
        .maybeSingle();
      if (error) throw new AuthUnavailableError(`user lookup by secret failed (${error.code})`);
      return data?.id ?? null;
    },

    async summarize(userId) {
      const [user, cards, mandates] = await Promise.all([
        client.from("users").select("mcp_secret_hash").eq("id", userId).maybeSingle(),
        client.from("cards").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "active"),
        client
          .from("mandates")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("status", "active")
          .gt("expires_at", new Date().toISOString()),
      ]);
      const failed = user.error ?? cards.error ?? mandates.error;
      if (failed) throw new AuthUnavailableError(`account summary failed (${failed.code})`);

      return {
        hasCard: (cards.count ?? 0) > 0,
        hasActiveMandate: (mandates.count ?? 0) > 0,
        // Only whether a secret exists. The hash itself never leaves this function.
        hasMcpSecret: Boolean(user.data?.mcp_secret_hash),
      };
    },
  };
}
