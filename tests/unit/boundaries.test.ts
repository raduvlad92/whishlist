import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const files = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(dir, name));

/**
 * An owner query that merely reads one of these re-runs when a gift is reserved, which the owner
 * can notice even if the result looks the same.
 */
test.each(files("convex/owner"))("%s stays blind to reservations", (file) => {
  const source = readFileSync(file, "utf8");
  expect(source).not.toMatch(/wishSlots|commitments|shareMarkers|receiptGrants|operations/);
  expect(source).not.toMatch(/from "\.\.\/(coordination|guest)\//);
});

test.each(files("convex/guest"))("%s exposes no public function", (file) => {
  expect(readFileSync(file, "utf8")).not.toMatch(/=\s*(query|mutation|action)\(/);
});
