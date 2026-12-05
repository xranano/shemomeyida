// Checks the live audit log in Supabase. Run with: npm run audit:verify
// Exit code 0 when the chain is intact, 1 when it is broken or can't be read.
import { verifyAuditChain } from "./audit";

async function main(): Promise<number> {
  try {
    const result = await verifyAuditChain();
    if (result.ok) {
      console.log(`chain intact (${result.rows} rows)`);
      return 0;
    }
    console.error(`chain broken: ${result.problem} at seq ${result.brokenAtSeq} (${result.rows} rows)`);
    return 1;
  } catch (error) {
    console.error("could not read the audit log:", error instanceof Error ? error.message : error);
    return 1;
  }
}

main().then((exitCode) => {
  process.exitCode = exitCode;
});
