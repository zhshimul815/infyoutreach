/** Minimal test harness shared by all suites. */
let passed = 0;
let failed = 0;
const failures: string[] = [];

export function check(name: string, condition: boolean, detail = ""): void {
  if (condition) {
    passed++;
  } else {
    failed++;
    failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
    console.error(`  FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

export function eq<T>(name: string, actual: T, expected: T): void {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

export function summary(suite: string): { passed: number; failed: number } {
  console.log(`[${suite}] ${passed} passed, ${failed} failed`);
  if (failures.length) console.log(`[${suite}] failures:\n - ${failures.join("\n - ")}`);
  return { passed, failed };
}
