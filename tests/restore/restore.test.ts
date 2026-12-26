import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { openBackup, restore } from "../../scripts/backups.ts";
import { COUNT, NEWEST } from "../../shared/backup.ts";
import { type ListView, type Receipt, servicePaths } from "../../shared/contracts.ts";
import type { Health } from "../../shared/health.ts";
import { backUp } from "../../worker/backup.ts";
import type { Env } from "../../worker/env.ts";
import {
  callService,
  deleteAccount,
  type Guest,
  guestWishes,
  openLink,
  ownerClient,
  recover,
  runMutation,
  seedLeo,
  siteUrl,
} from "../backend.ts";

const { serviceKey, backupKey } = JSON.parse(readFileSync(".local/keys.json", "utf8"));

/** What worker/backup.ts puts into the bucket. */
async function makeBackup() {
  const files = new Map<string, string>();
  const env = {
    CONVEX_SITE_URL: siteUrl,
    SERVICE_KEY_ID: serviceKey.id,
    SERVICE_KEY_SECRET: serviceKey.secret,
    BACKUPS: { put: async (name: string, text: string) => files.set(name, text) },
  };
  await runMutation(internal.testing.forgetJob, { job: "backup" });
  await backUp(env as unknown as Env);
  return { files, name: files.get(NEWEST)! };
}

async function take(guest: Guest, name: string) {
  const [wish] = guestWishes(guest.list);
  const option = wish!.options.find(({ label }) => label === name)!;
  const { body } = await guest.reserve(wish!.id, option.id, wish!.view);
  return body.receipt!;
}
const leaveName = ({ sessionDigest }: Guest, { id: receiptId }: Receipt, name: string | null) =>
  callService(servicePaths.name, { sessionDigest, receiptId, name });
const giftsOf = async ({ sessionDigest }: Guest) =>
  (await callService<{ receipts: Receipt[] }>(servicePaths.receipts, { sessionDigest })).body
    .receipts;

test("a backup brings everything back, except for what people took back since", async () => {
  const kept = await seedLeo();
  const maria = await openLink(kept.links.class);
  const receipt = await take(maria, "Moon");
  await leaveName(maria, receipt, "Maria");
  const privateLink = await maria.issue(receipt);
  const closed = await seedLeo();
  const deleted = await seedLeo();
  const named = await seedLeo();
  const tom = await openLink(named.links.class);
  const toms = await take(tom, "Mars");
  await leaveName(tom, toms, "Tom");

  const { files, name } = await makeBackup();
  expect(files.get(`${name}/${COUNT}`)).toBe(String(files.size - 2));
  for (const text of files.values()) expect(text).not.toContain("Leo's birthday");

  // What a mistake of ours could do.
  const owner = await ownerClient(kept.owner);
  const list = async (who = owner, { listId } = kept) => who.query(api.owner.lists.get, { listId });
  const { id: wishId, revision } = (await list())!.wishes[0]!;
  await owner.mutation(api.owner.wishes.withdraw, { wishId, revision });
  expect((await list())!.wishes).toEqual([]);
  const version = async () => {
    const { publicId } = kept.links.class;
    const visitor = { publicId, sessionDigest: maria.sessionDigest, ownerDigest: null };
    return (await callService(servicePaths.version, visitor)).body;
  };
  const before = await version();

  // What people did on purpose.
  const [family] = (await owner.query(api.owner.shares.forList, { listId: kept.listId })).filter(
    ({ label }) => label === "Family",
  );
  await owner.mutation(api.owner.shares.revoke, { shareId: family!.id });
  await (
    await ownerClient(closed.owner)
  ).mutation(api.owner.lists.close, {
    listId: closed.listId,
    archive: false,
  });
  await deleteAccount(deleted.owner);
  await leaveName(tom, toms, null);
  // Came after the backup, so nothing of it is left.
  const later = await seedLeo();

  const backup = await openBackup((part) => files.get(part)!, name, backupKey);
  const count = await restore(backup, { trust: "links", target: [], file: ".local/restore.zip" });
  expect(count).toBeGreaterThanOrEqual(1);

  expect((await list())!.wishes).toMatchObject([{ id: wishId, title: "One space puzzle" }]);
  const [gift] = await giftsOf(maria);
  expect(gift).toMatchObject({ id: receipt.id, state: "reserved", guestName: "Maria" });
  // Her page notices that it has to load the list again.
  expect(await version()).not.toEqual(before);
  const seen = (await maria.read()).body as ListView;
  expect(guestWishes(seen)[0]).toMatchObject({ status: "mine" });
  expect((await maria.change(gift!, "confirm")).body.receipt).toMatchObject({ state: "bought" });

  await expect(openLink(kept.links.family)).rejects.toThrow("404");
  await expect(openLink(closed.links.class)).rejects.toThrow("404");
  expect(await list(await ownerClient(closed.owner), closed)).toMatchObject({ state: "closed" });
  await expect(openLink(deleted.links.class)).rejects.toThrow("404");
  await expect(openLink(later.links.class)).rejects.toThrow("404");
  expect((await recover(privateLink)).status).toBe(404);
  expect((await giftsOf(tom))[0]).toMatchObject({ id: toms.id, guestName: null });

  const { attention } = (await callService<Health>(servicePaths.health, {})).body;
  expect(attention).not.toContain("allocation");
  expect(attention).not.toContain("exposure");
});
