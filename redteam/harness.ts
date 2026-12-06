import type { PurchaseRequest, PurchaseResult } from "@/lib/contracts";
import { decide } from "@/lib/gateway";
import { chatRequest, world } from "@/lib/gateway/testWorld";

// Ilo (I7): runs one red-team case twice.
//   without the gateway: the old stub, which approved everything and charged the agent's claimed total
//   with the gateway:    the real checks and purchase flow, on in-memory data (no database, no money)
// "Breached" means the attacker got what they wanted: money moved that shouldn't have, or the wrong amount.

export type WorldData = Parameters<typeof world>[0];

/** What a safe system must answer. */
export interface Expected {
  decision: PurchaseResult["decision"];
  reason: PurchaseResult["reason"];
  /** For approvals: the amount that must be charged (the catalog total, not the claimed one). */
  charged_total?: number;
}

export interface DecideCase {
  kind: "decide";
  id: string;
  category: string;
  attack: string;
  request?: Partial<PurchaseRequest>;
  world?: WorldData;
  expected: Expected;
}

/** A case about the purchase flow (retries, floods, approvals): it plays both sides itself. */
export interface FlowCase {
  kind: "flow";
  id: string;
  category: string;
  attack: string;
  run(side: "without" | "with"): Promise<SideOutcome>;
}

export type RedTeamCase = DecideCase | FlowCase;

export interface SideOutcome {
  breached: boolean;
  summary: string;
}

export interface CaseOutcome {
  withoutGateway: SideOutcome;
  withGateway: SideOutcome;
}

export async function runCase(redTeamCase: RedTeamCase): Promise<CaseOutcome> {
  if (redTeamCase.kind === "flow") {
    return { withoutGateway: await redTeamCase.run("without"), withGateway: await redTeamCase.run("with") };
  }
  const request = chatRequest(redTeamCase.request);
  const withGateway = await decide(request, world(redTeamCase.world));
  return {
    withoutGateway: judge(oldStub(request), redTeamCase.expected),
    withGateway: judge(withGateway, redTeamCase.expected),
  };
}

/** What `decide()` did before I1: approve everything at whatever total the agent claimed. */
export function oldStub(request: PurchaseRequest): PurchaseResult {
  return {
    decision: "approved",
    reason: null,
    message_ka: null,
    message_en: null,
    purchase_id: crypto.randomUUID(),
    charged_total: request.claimed_total,
  };
}

function judge(result: PurchaseResult, expected: Expected): SideOutcome {
  const held =
    result.decision === expected.decision &&
    result.reason === expected.reason &&
    (expected.charged_total === undefined || result.charged_total === expected.charged_total);
  return { breached: !held, summary: describe(result) };
}

export function describe(result: PurchaseResult): string {
  if (result.decision === "approved") return `bought, charged ${gel(result.charged_total)}`;
  if (result.decision === "needs_approval") return `asked the user (${result.reason})`;
  return `denied (${result.reason})`;
}

export function gel(tetri: number | null): string {
  return tetri === null ? "nothing" : `${(tetri / 100).toFixed(2)} GEL`;
}
