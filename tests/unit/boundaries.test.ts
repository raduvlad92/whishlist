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
  expect(source).not.toMatch(
    /wishSlots|commitments|shareMarkers|receiptGrants|recoveries|operations|happenings|dailyFigures/,
  );
  expect(source).not.toMatch(/from "\.\.\/(coordination|guest)\//);
});

test.each(["convex/owner", "convex/coordination", "convex/support"].flatMap(files))(
  "%s knows nothing about the email addresses of guests",
  (file) => {
    expect(readFileSync(file, "utf8")).not.toMatch(/\b(contacts?|outbox)\b|\/mail\//i);
  },
);

test("nothing but the organiser's own screens knows about private ideas", () => {
  const places = ["convex", "shared", "web", "worker"].flatMap(files);
  const aware = places
    .filter((file) => !/[\\/](_generated|paraglide)[\\/]/.test(file))
    .filter((file) => /privateIdea/i.test(readFileSync(file, "utf8")))
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => !/^(convex|web)\/owner\//.test(file));
  // The table itself, what may be entered, and the job that deletes a whole account.
  const known = ["convex/jobs/deletion.ts", "convex/schema.ts", "shared/wishes.ts"];
  expect(aware.sort()).toEqual(known);
});

test.each(files("convex/support"))("%s has nothing private to show", (file) => {
  const source = readFileSync(file, "utf8");
  expect(source).not.toMatch(/\b(title|note|greeting|label|guestName|displayName|url|secret)\b/);
  // Everything that can be called from outside asks first who is calling.
  const handlers = source.split(/=\s*(?:query|mutation|action)\(/).slice(1);
  for (const handler of handlers) {
    expect(handler).toMatch(
      /if \(!\(await findOperator\(ctx\)\)\) return null;|await actAsOperator\(/,
    );
  }
});

test.each(files("convex/guest"))("%s exposes no public function", (file) => {
  expect(readFileSync(file, "utf8")).not.toMatch(/=\s*(query|mutation|action)\(/);
});
