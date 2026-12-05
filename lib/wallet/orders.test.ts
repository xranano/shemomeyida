import { test } from "node:test";
import assert from "node:assert/strict";
import { agentMay, nextStatus } from "./orders";

test("the transition table", () => {
  assert.equal(nextStatus("pending_confirmation", "confirm"), "active");
  assert.equal(nextStatus("active", "pause"), "paused");
  assert.equal(nextStatus("paused", "resume"), "active");
  for (const from of ["pending_confirmation", "active", "paused"] as const) {
    assert.equal(nextStatus(from, "cancel"), "cancelled");
  }
});

test("moves outside the table are refused", () => {
  assert.equal(nextStatus("done", "cancel"), null);
  assert.equal(nextStatus("cancelled", "cancel"), null);
  assert.equal(nextStatus("active", "confirm"), null);
  assert.equal(nextStatus("pending_confirmation", "pause"), null);
  assert.equal(nextStatus("active", "resume"), null);
  assert.equal(nextStatus("done", "resume"), null);
});

test("the agent can't confirm or resume", () => {
  assert.equal(agentMay("confirm"), false);
  assert.equal(agentMay("resume"), false);
  assert.equal(agentMay("pause"), true);
  assert.equal(agentMay("cancel"), true);
});
