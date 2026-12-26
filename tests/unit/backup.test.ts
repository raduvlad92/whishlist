import { afterEach, expect, test, vi } from "vitest";
import { seal } from "../../convex/jobs/backup.ts";
import { createBackupKey, publicHalf } from "../../scripts/backupKey.ts";
import { combine, openBackup, type Tables, tableNumber } from "../../scripts/backups.ts";
import type { BackupPart, Row } from "../../shared/backup.ts";
import { servicePaths } from "../../shared/contracts.ts";
import { startWorker } from "../fixtures/worker.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const row = (_id: string, fields: object = {}): Row => ({ _id, _creationTime: 1, ...fields });

/** A Worker that gets these parts from Convex, one after the other. */
function startBackup(parts: string[], broken = -1) {
  vi.useFakeTimers({ now: new Date("2027-03-14T01:37:05Z") });
  return startWorker({
    answer: ({ path, body }) => {
      if (path === servicePaths.sweepPictures) return Response.json({ pictures: [] });
      if (path !== servicePaths.backup) return Response.json(null);
      const { at } = body as { at: { cursor: string } | null };
      const index = Number(at?.cursor ?? 0);
      if (index === broken) return Response.json({}, { status: 500 });
      const next = index + 1 < parts.length ? { table: "lists", cursor: String(index + 1) } : null;
      return Response.json({ part: parts[index] ?? null, next });
    },
  });
}

test("a backup only counts once all of it is there", async () => {
  const { tick, backups, calls } = startBackup(["one", "two", "three"]);
  await tick();
  expect([...backups]).toEqual([
    ["2027-03-14T01-37/0", "one"],
    ["2027-03-14T01-37/1", "two"],
    ["2027-03-14T01-37/2", "three"],
    ["2027-03-14T01-37/count", "3"],
    ["newest", "2027-03-14T01-37"],
  ]);
  expect(calls.at(-1)!.path).toBe(servicePaths.finishBackup);
});

test("half a backup is never taken for a whole one", async () => {
  const { tick, backups, calls } = startBackup(["one", "two", "three"], 1);
  await tick().catch(() => undefined);
  expect([...backups.keys()]).toEqual(["2027-03-14T01-37/0"]);
  expect(calls.map(({ path }) => path)).not.toContain(servicePaths.finishBackup);

  const key = await createBackupKey();
  const read = (name: string) => backups.get(name) ?? "";
  await expect(openBackup(read, "2027-03-14T01-37", key)).rejects.toThrow("not complete");
});

test("nothing happens if it is not time for one", async () => {
  const { tick, backups, calls } = startBackup([]);
  await tick();
  expect(backups.size).toBe(0);
  expect(calls.map(({ path }) => path)).not.toContain(servicePaths.finishBackup);
});

test("only the other half of the key opens a backup, and a changed one does not open", async () => {
  const key = await createBackupKey();
  vi.stubEnv("BACKUP_KEY", JSON.stringify(publicHalf(key)));
  const parts: BackupPart[] = [
    { table: "lists", rows: [row("a")] },
    { table: "lists", rows: [row("b")] },
    { table: "wishes", rows: [] },
  ];
  const sealed = await Promise.all(parts.map(seal));
  const files = new Map([["x/count", "3"], ...sealed.map((text, i) => [`x/${i}`, text] as const)]);
  const read = (name: string) => files.get(name)!;
  expect(await openBackup(read, "x", key)).toEqual(
    new Map([
      ["lists", [row("a"), row("b")]],
      ["wishes", []],
    ]),
  );
  await expect(openBackup(read, "x", await createBackupKey())).rejects.toThrow();
  await expect(openBackup(read, "x", publicHalf(key))).rejects.toThrow();
  const [header, , iv, text, tag] = sealed[1]!.split(".");
  files.set(
    "x/1",
    [header, "", iv, `${text!.startsWith("A") ? "B" : "A"}${text!.slice(1)}`, tag].join("."),
  );
  await expect(openBackup(read, "x", key)).rejects.toThrow();
});

const NOW = 1_000;
const share = (id: string, fields: object = {}) =>
  row(id, { state: "active", version: 1, secretDigest: "old", expiresAt: null, ...fields });
const backup: Tables = new Map([
  ["deletionLedger", []],
  ["pictures", [row("p1", { state: "ready" })]],
  ["shares", [share("s1", { label: "Class" }), share("s2")]],
  ["shareSecrets", [row("k1", { shareId: "s1", copy: "old" })]],
  ["lists", [row("l1", { state: "active", title: "Before", closedAt: null })]],
  ["commitments", [row("c1", { guestName: "Tom" }), row("c2", { guestName: "Eva" }), row("c3")]],
  ["wishes", [row("w1", { title: "Puzzle" })]],
]);
const current: Tables = new Map([
  ["deletionLedger", [row("d1")]],
  ["pictures", [row("p1", { state: "removed" }), row("p2", { state: "ready" })]],
  [
    "shares",
    [
      share("s1", { label: "Damaged", version: 2, secretDigest: "new" }),
      share("s2", { state: "revoked", suspended: true }),
      share("s3"),
    ],
  ],
  [
    "shareSecrets",
    [row("k2", { shareId: "s1", copy: "new" }), row("k3", { shareId: "s3", copy: "later" })],
  ],
  ["lists", [row("l1", { state: "closed", title: "Damaged", closedAt: 5 })]],
  ["commitments", [row("c1"), row("c2", { guestName: "Eve" }), row("c3", { guestName: "Ann" })]],
  ["wishes", []],
]);
const sorted = (tables: Tables) => Object.fromEntries(tables);

test("what people took back since the backup stays that way", () => {
  expect(sorted(combine(backup, current, "links", NOW))).toEqual({
    deletionLedger: [row("d1")],
    pictures: [row("p1", { state: "ready" }), row("p2", { state: "removed", changedAt: NOW })],
    shares: [
      share("s1", { label: "Class", version: 2, secretDigest: "new" }),
      share("s2", { state: "revoked", suspended: true }),
    ],
    shareSecrets: [row("k2", { shareId: "s1", copy: "new" })],
    lists: [row("l1", { state: "closed", title: "Before", closedAt: 5 })],
    commitments: [row("c1"), row("c2", { guestName: "Eva" }), row("c3")],
    wishes: [row("w1", { title: "Puzzle" })],
  });
});

test("if links and lists were damaged too, only deletions are still believed", () => {
  const { deletionLedger, pictures, ...others } = sorted(
    combine(backup, current, "deletions", NOW),
  );
  expect(deletionLedger).toEqual([row("d1")]);
  expect(pictures).toHaveLength(2);
  const { deletionLedger: _, pictures: __, ...before } = sorted(backup);
  expect(others).toEqual(before);
});

test("if nothing can be believed, the backup is all there is", () => {
  expect(combine(backup, new Map(), "nothing", NOW)).toEqual(backup);
});

test("the number of a table is read from any of its IDs", () => {
  // Convex made these.
  expect(tableNumber("j57793e8aghvg685r7en1sqk1d8mts8q")).toBe(10_001);
  expect(tableNumber("kd7dyp7fvsc4w7m8h1ddhx85rd8mtkpd")).toBe(10_011);
  expect(tableNumber("ns7c0gm161gfdfa0f8jx5qx0qd8mtjsm")).toBe(10_030);
  expect(() => tableNumber("j")).toThrow("Not an ID");
});
