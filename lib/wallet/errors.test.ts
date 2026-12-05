import { test } from "node:test";
import assert from "node:assert/strict";
import { MESSAGES_KA, WalletError } from "./errors";

test("every error code has a Georgian message", () => {
  for (const [code, message] of Object.entries(MESSAGES_KA)) {
    assert.match(message, /[ა-ჿ]/, `${code} has no Georgian text`);
  }
});

test("a WalletError carries its status and message", () => {
  const error = new WalletError("bad_transition", { from: "done", action: "cancel" });
  assert.equal(error.status, 409);
  assert.equal(error.message_ka, MESSAGES_KA.bad_transition);
  assert.deepEqual(error.details, { from: "done", action: "cancel" });
});
