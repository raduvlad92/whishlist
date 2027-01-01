import { compactDecrypt, importJWK } from "jose";
import { expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import schema from "../../convex/schema.ts";
import { createBackupKey, publicHalf } from "../../scripts/backupKey.ts";
import type { BackupPart, BackupPosition, BackupReply } from "../../shared/backup.ts";
import { servicePaths } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../../shared/serviceToken.ts";
import { DAY, setup } from "./setup.ts";

const HOUR = DAY / 24;

async function withBackups() {
  const service = { id: "test", secret: randomSecret() };
  vi.stubEnv("SERVICE_KEYS", JSON.stringify({ [service.id]: service.secret }));
  const key = await createBackupKey();
  vi.stubEnv("BACKUP_KEY", JSON.stringify(publicHalf(key)));
  const context = await setup();
  const { t } = context;
  /** What the Worker does. */
  const call = async (path: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    const headers = { [SERVICE_TOKEN_HEADER]: await signServiceToken(service, path, body) };
    const response = await t.fetch(path, { method: "POST", headers, body });
    return { status: response.status, body: await response.json() };
  };
  const ask = async (at: BackupPosition | null = null) =>
    (await call(servicePaths.backup, { at })).body as BackupReply;
  /** Every part of a backup, still encrypted. */
  const collect = async () => {
    const parts: string[] = [];
    let at: BackupPosition | null = null;
    do {
      const reply = await ask(at);
      if (reply.part === null) break;
      parts.push(reply.part);
      at = reply.next;
    } while (at);
    return parts;
  };
  const open = async (part: string) => {
    const { plaintext } = await compactDecrypt(part, await importJWK(key, "ECDH-ES"));
    return JSON.parse(new TextDecoder().decode(plaintext)) as BackupPart;
  };
  const finish = () => call(servicePaths.finishBackup, {});
  return { ...context, call, ask, collect, open, finish };
}

test("a backup has every table in it, except for what must never come back", async () => {
  const { t, collect, open, listId } = await withBackups();
  const parts = await collect();
  for (const part of parts) expect(part).toMatch(/^[\w-]+\.\.[\w-]+\.[\w-]+\.[\w-]+$/);

  const opened = await Promise.all(parts.map(open));
  const left = ["contacts", "outbox", "recoveries", "shareMarkers"];
  // Made again as soon as somebody reads the ideas.
  left.push("translations", "translationCounts");
  expect(opened.map(({ table }) => table).sort()).toEqual(
    Object.keys(schema.tables)
      .filter((table) => !left.includes(table))
      .sort(),
  );
  const { rows } = opened.find(({ table }) => table === "lists")!;
  expect(rows).toEqual([await t.run((ctx) => ctx.db.get("lists", listId))]);
});

test("a table that is too big for one part continues in the next one", async () => {
  const { t, ask, open } = await withBackups();
  await t.run(async (ctx) => {
    for (let index = 0; index < 5_001; index++) {
      await ctx.db.insert("dailyFigures", { day: String(index), counts: {} });
    }
  });
  const first = await ask({ table: "dailyFigures", cursor: null });
  expect(first).toMatchObject({ next: { table: "dailyFigures", cursor: expect.any(String) } });
  if (first.part === null) throw new Error("Expected a part");
  const second = await ask(first.next);
  if (second.part === null) throw new Error("Expected a part");
  expect(second.next?.table).not.toBe("dailyFigures");
  const days = [...(await open(first.part)).rows, ...(await open(second.part)).rows];
  expect(new Set(days.map(({ day }) => day)).size).toBe(5_001);
});

test("there is one a day, and another attempt if one did not finish", async () => {
  const { t, ask, finish } = await withBackups();
  const nothing = { part: null };
  expect(await ask()).not.toEqual(nothing);
  vi.advanceTimersByTime(4 * HOUR);
  expect(await ask()).not.toEqual(nothing);
  expect((await finish()).status).toBe(200);

  for (let hours = 4; hours < 22; hours += 4) {
    vi.advanceTimersByTime(4 * HOUR);
    expect(await ask()).toEqual(nothing);
  }
  const attention = () => t.query(internal.health.attention, { now: Date.now() });
  vi.advanceTimersByTime(4 * HOUR);
  expect(await ask()).not.toEqual(nothing);
  expect(await attention()).toEqual([]);

  // Nobody would notice otherwise that there are no backups any more.
  vi.advanceTimersByTime(4 * HOUR);
  expect(await attention()).toEqual(["overdue_jobs"]);
});

test("without a key there are no backups, and none is made while everything is off", async () => {
  const { t, call, ask } = await withBackups();
  vi.stubEnv("PAUSED", "everything");
  expect((await call(servicePaths.backup, { at: null })).status).toBe(503);
  vi.stubEnv("PAUSED", "");
  vi.stubEnv("BACKUP_KEY", undefined);
  expect(await ask()).toEqual({ part: null });
  expect(await t.run((ctx) => ctx.db.query("jobRuns").collect())).toEqual([]);
});
