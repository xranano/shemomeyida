import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTH_LIMITS } from "./limits";
import { authMessagesKa } from "./messages";

test("the messages say the limits the code really uses", () => {
  const messages = authMessagesKa(AUTH_LIMITS);

  assert.match(messages.too_many_attempts, /15 წუთში/);
  assert.match(messages.weak_password, /8 სიმბოლო/);
});

test("changing a limit changes what the user is told", () => {
  const messages = authMessagesKa({ ...AUTH_LIMITS, minPasswordLength: 12, codeLockMs: 30 * 60_000 });

  assert.match(messages.too_many_attempts, /30 წუთში/);
  assert.match(messages.weak_password, /12 სიმბოლო/);
});
