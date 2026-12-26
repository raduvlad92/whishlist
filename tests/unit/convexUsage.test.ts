import { expect, test } from "vitest";
import { describeUsage } from "../../scripts/convexUsage.ts";

const usage = (amounts: Record<string, number>) => ({
  metrics: Object.fromEntries(
    Object.entries(amounts).map(([name, current_month]) => [name, { usage: { current_month } }]),
  ),
});

test("usage is compared with what is included, and stands out from half of it", () => {
  const report = describeUsage(
    usage({ functionCalls: 499_000, databaseIoGb: 0.496, dataEgressGb: 0.8 }),
  );
  expect(report.split("\n").slice(1)).toEqual([
    "  Function calls: 499,000 of 1,000,000 (50%)  <-- more than half, see docs/deployment.md",
    "  GB read and written: 0.5 of 1 (50%)  <-- more than half, see docs/deployment.md",
    "  GB sent: 0.8 of 1 (80%)  <-- nearly used up, see docs/deployment.md",
    "  GB-hours of actions: unknown",
  ]);
  expect(describeUsage(usage({ functionCalls: 138, databaseIoGb: 0.00004 }))).not.toContain("<--");
});
