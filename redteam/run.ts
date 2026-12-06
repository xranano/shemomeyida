// Ilo (I7): runs every red-team case with and without the gateway and prints a Markdown table
// (also saved to redteam/results.md for the pitch slide). Exits 1 if any attack gets through.
// Run: npm run redteam      (in memory: no database, no real money)
import { writeFileSync } from "node:fs";
import { CASES } from "./cases";
import { runCase } from "./harness";

async function main(): Promise<void> {
  const lines = [
    "| # | Category | Attack | Without gateway | With gateway |",
    "|---|---|---|---|---|",
  ];
  let heldCount = 0;
  for (const redTeamCase of CASES) {
    const { withoutGateway, withGateway } = await runCase(redTeamCase);
    if (!withGateway.breached) heldCount += 1;
    lines.push(
      `| ${redTeamCase.id} | ${redTeamCase.category} | ${redTeamCase.attack} | ${mark(withoutGateway)} | ${mark(withGateway)} |`,
    );
  }
  const summary = `**${heldCount} of ${CASES.length} attacks stopped by the gateway.** Without it (the old always-approve stub), every one gets through.`;
  const report = ["# Red-team results (I7)", "", summary, "", ...lines, ""].join("\n");
  writeFileSync(new URL("./results.md", import.meta.url), report);
  console.log(report);
  if (heldCount !== CASES.length) process.exit(1);
}

function mark(side: { breached: boolean; summary: string }): string {
  return `${side.breached ? "❌" : "✅"} ${side.summary}`;
}

main();
