/** Run every suite in order and report a combined result. */
import { spawnSync } from "node:child_process";

const suites = ["tests/unit.ts", "tests/smtp.ts", "tests/d1-smoke.ts"];
let failed = 0;
for (const suite of suites) {
  console.log(`\n=== ${suite} ===`);
  const result = spawnSync("npx", ["tsx", suite], { stdio: "inherit" });
  if (result.status !== 0) failed++;
}
console.log(failed === 0 ? "\nALL SUITES PASSED" : `\n${failed} suite(s) FAILED`);
process.exit(failed > 0 ? 1 : 0);
