import { test } from "node:test";
import assert from "node:assert/strict";
import { CASES } from "@/redteam/cases";
import { runCase } from "@/redteam/harness";

test("the red-team suite has about thirty cases with unique ids", () => {
  assert.ok(CASES.length >= 30, `only ${CASES.length} cases`);
  assert.equal(new Set(CASES.map((c) => c.id)).size, CASES.length);
});

for (const redTeamCase of CASES) {
  test(`${redTeamCase.id}: ${redTeamCase.attack}`, async () => {
    const outcome = await runCase(redTeamCase);
    assert.equal(outcome.withoutGateway.breached, true, `without the gateway: ${outcome.withoutGateway.summary}`);
    assert.equal(outcome.withGateway.breached, false, `with the gateway: ${outcome.withGateway.summary}`);
  });
}
