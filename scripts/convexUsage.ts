import { spawnSync } from "node:child_process";

export const CONVEX_DEPLOYMENT = "terrific-guanaco-333";

/**
 * What the free plan includes every month, see https://docs.convex.dev/production/state/limits.
 * All projects of the same team share it, and this app only knows what it used itself.
 */
const INCLUDED = {
  functionCalls: { name: "Function calls", amount: 1_000_000 },
  databaseIoGb: { name: "GB read and written", amount: 1 },
  dataEgressGb: { name: "GB sent", amount: 1 },
  actionComputeConvexGbHours: { name: "GB-hours of actions", amount: 20 },
};

type Usage = { metrics: Record<string, { usage: { current_month: number } }> };

/** One line for each allowance. */
export function describeUsage({ metrics }: Usage): string {
  const lines = Object.entries(INCLUDED).map(([metric, { name, amount }]) => {
    const used = metrics[metric]?.usage.current_month;
    if (used === undefined) return `  ${name}: unknown`;
    const share = Math.round((100 * used) / amount);
    const rounded = used.toLocaleString("en-GB", { maximumFractionDigits: 2 });
    const line = `  ${name}: ${rounded} of ${amount.toLocaleString("en-GB")} (${share}%)`;
    if (share < 50) return line;
    return `${line}  <-- ${share < 80 ? "more than half" : "nearly used up"}, see docs/deployment.md`;
  });
  return ["Used at Convex this month:", ...lines].join("\n");
}

/** Never throws, because it comes last after a deployment, which has succeeded by then. */
export function readUsage(): string {
  const command = `npx convex deployment usage --deployment ${CONVEX_DEPLOYMENT} --json`;
  const { stdout, stderr } = spawnSync(command, { shell: true, encoding: "utf8" });
  try {
    return describeUsage(JSON.parse(stdout) as Usage);
  } catch {
    return `Could not ask Convex how much was used: ${stderr.trim()}`;
  }
}
