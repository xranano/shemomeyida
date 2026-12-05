import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMe } from "./me";
import type { UserDirectory } from "./ports";

test("describes the signed-in user's setup with only the agreed fields", async () => {
  const directory: UserDirectory = {
    findByAuthUserId: async () => null,
    summarize: async (userId) =>
      userId === "user-42"
        ? { hasCard: true, hasActiveMandate: false, hasMcpSecret: true }
        : { hasCard: false, hasActiveMandate: false, hasMcpSecret: false },
  };

  const me = await buildMe({ userId: "user-42", email: "nino@example.com" }, directory);

  assert.deepEqual(me, {
    user_id: "user-42",
    email: "nino@example.com",
    has_card: true,
    has_active_mandate: false,
    has_mcp_secret: true,
  });
});
