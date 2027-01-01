import { exportJWK, generateKeyPair } from "jose";
import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import schema from "../../convex/schema.ts";
import { signOwnerToken } from "../../scripts/ownerToken.ts";
import { TEST_ISSUER } from "../../shared/authProviders.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { party, refused, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const { account, imports, lists, privateIdeas, removal, wishes } = api.owner;
const { begin, erase, reapply, resume } = internal.jobs.deletion;

/** An organiser who uses everything there is, with a guest who chose something. */
async function withAccount() {
  const context = await withOwners(withTelescope);
  const { t, owner, stranger, listId, links, exchange, reserve, leaveName } = context;
  const parent = (await exchange(links.class))!;
  const result = await reserve(links.class, parent, "Mars");
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  const { receipt } = result;
  await leaveName(parent, receipt, "Maria");
  await owner.mutation(account.rememberBrowser, { digest: "a".repeat(43) });
  const idea = { title: "Slippers", details: "", price: null, url: "", note: null, date: null };
  const forGrandma = { idea: { ...idea, profileName: "Grandma", tags: [] } };
  await owner.mutation(privateIdeas.add, forGrandma);
  const text = "https://example.com/a\nhttps://example.com/b";
  const batchId = await owner.mutation(imports.start, { listId, draftKey: "paste", text });

  const theirs = await stranger.mutation(lists.create, {
    draftKey: "theirs",
    list: party,
    wishes: ["Ball"],
  });
  await stranger.mutation(privateIdeas.add, forGrandma);
  for (const [who, list] of [[owner, listId], [stranger, theirs]] as const) {
    for (const one of [list, null]) {
      await who.mutation(internal.owner.translations.take, { listId: one, language: "de" });
    }
  }

  const run = async () => {
    for (let round = 0; round < 60; round++) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }
  };
  /** How many rows there are in every table that is not empty. */
  const counts = () =>
    t.run(async (ctx) => {
      const found: Record<string, number> = {};
      for (const table of Object.keys(schema.tables) as (keyof typeof schema.tables)[]) {
        const { length } = await ctx.db.query(table).collect();
        if (length > 0) found[table] = length;
      }
      return found;
    });
  const ledger = () => t.run((ctx) => ctx.db.query("deletionLedger").collect());
  const start = () => t.mutation(begin, { tokenIdentifier: "owner" });
  return { ...context, parent, receipt, batchId, theirs, run, counts, ledger, start };
}

/** What is left of somebody with one list, one idea on it and one private idea. */
const onlyTheirs = {
  accounts: 1,
  profiles: 2,
  lists: 1,
  wishes: 1,
  options: 1,
  wishSlots: 1,
  privateIdeas: 1,
  translations: 2,
  // Their own, and the one for everyone together.
  translationCounts: 2,
};

test("access ends at once, for the organiser and for guests", async () => {
  const context = await withAccount();
  const { owner, listId, links, exchange, view, mine, issue, recover, parent, receipt } = context;
  const privateLink = (await issue(parent, receipt))!;
  await context.start();
  // Nothing has been deleted yet at this point.
  expect((await context.counts()).commitments).toBe(1);

  const attempts = [
    () => owner.query(lists.mine, {}),
    () => owner.query(lists.get, { listId }),
    () => owner.query(privateIdeas.mine, {}),
    () => owner.mutation(wishes.add, { listId, wish: simpleWish("Kite") }),
    () => owner.query(api.coordination.gifts.review, { listId }),
    () => owner.query(api.owner.data.overview, {}),
  ];
  for (const attempt of attempts) await expect(attempt()).rejects.toThrow("No account");

  expect(await exchange(links.family)).toBeNull();
  expect(await view(links.class, parent)).toBeNull();
  expect(await mine(parent)).toEqual([]);
  expect(await recover(privateLink)).toBeNull();
});

test("afterwards nothing of it is left, and nobody else lost anything", async () => {
  const { stranger, theirs, run, counts, ledger, start } = await withAccount();
  const before = await stranger.query(lists.get, { listId: theirs });
  await start();
  await run();
  expect(await counts()).toEqual({
    ...onlyTheirs,
    deletionLedger: 1,
    // These say nothing about the account. They go when their own time is up.
    guestSessions: 1,
    operations: 1,
  });
  expect(await stranger.query(lists.get, { listId: theirs })).toEqual(before);
  expect(await ledger()).toMatchObject([
    { tokenIdentifier: "owner", erasedAt: expect.any(Number) },
  ]);
  const jobs = await stranger.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  expect(jobs.filter(({ state }) => state.kind === "failed")).toEqual([]);
});

test("a big list with many guests goes as well", async () => {
  const { t, owner, listId, wishes: seeded, run, counts, start } = await withAccount();
  for (let count = 0; count < 25; count++) {
    await owner.mutation(wishes.add, { listId, wish: simpleWish(`Idea ${count}`) });
  }
  const { id: wishId, options } = seeded[1]!;
  await t.run(async (ctx) => {
    const [first] = await ctx.db.query("commitments").collect();
    const { _id, _creationTime, ...commitment } = first!;
    const [share] = await ctx.db.query("shares").collect();
    const sessionId = (await ctx.db.query("guestSessions").first())!._id;
    for (let count = 0; count < 250; count++) {
      const optionId = Object.values(options)[0]!;
      const commitmentId = await ctx.db.insert("commitments", { ...commitment, wishId, optionId });
      const expiresAt = Date.now() + DAY;
      await ctx.db.insert("receiptGrants", { sessionId, commitmentId, wishId, expiresAt });
      const grant = { sessionId, shareId: share!._id, shareVersion: 1, expiresAt };
      await ctx.db.insert("shareGrants", grant);
    }
  });
  await start();
  await run();
  const left = { ...onlyTheirs, deletionLedger: 1, guestSessions: 1, operations: 1 };
  expect(await counts()).toEqual(left);
});

test("deleting in the middle of an import stops it and leaves nothing", async () => {
  const { owner, batchId, run, counts, start } = await withAccount();
  const { rows } = (await owner.query(imports.get, { batchId }))!;
  await start();
  const rowIds = rows.map(({ id }) => id);
  await expect(owner.mutation(imports.add, { batchId, rowIds })).rejects.toThrow("No account");
  await run();
  expect(await counts()).not.toHaveProperty("batches");
  expect(await counts()).not.toHaveProperty("batchRows");
  expect(await counts()).toMatchObject({ wishes: 1 });
});

test("a clean-up that stopped half-way goes on the next night", async () => {
  const { t, run, counts, ledger, start } = await withAccount();
  await start();
  const stop = () =>
    t.run(async (ctx) => {
      for (const { _id, state } of await ctx.db.system.query("_scheduled_functions").collect()) {
        if (state.kind === "pending") await ctx.scheduler.cancel(_id);
      }
    });
  const [entry] = await ledger();
  await t.mutation(erase, { accountId: entry!.accountId });
  await stop();
  await run();
  expect(await ledger()).toMatchObject([{ erasedAt: null }]);
  expect((await counts()).lists).toBe(2);

  await t.mutation(resume, {});
  await run();
  expect(await ledger()).toMatchObject([{ erasedAt: expect.any(Number) }]);
  expect(await counts()).toMatchObject(onlyTheirs);
  // Nothing is left to do for the night after.
  await t.mutation(resume, {});
  const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
  expect(jobs.filter(({ state }) => state.kind === "pending")).toEqual([]);
});

test("until the sign-in is gone too, it can't start over with an empty account", async () => {
  const { t, owner, stranger, run, ledger, start } = await withAccount();
  expect(await owner.query(removal.unfinished, {})).toBeNull();
  await start();
  await start();
  await run();
  expect(await ledger()).toHaveLength(1);
  await expect(owner.mutation(account.ensure, {})).rejects.toMatchObject(
    refused("account_deleted"),
  );
  const receipt = (await owner.query(removal.unfinished, {}))!;
  expect(receipt).toMatch(/^[0-9a-f-]{36}$/);
  expect(await stranger.query(removal.unfinished, {})).toBeNull();
  await expect(t.query(removal.unfinished, {})).rejects.toThrow("Not signed in");

  await t.mutation(removal.signInDeleted, { receipt: "something else" });
  expect(await owner.query(removal.unfinished, {})).toBe(receipt);
  await t.mutation(removal.signInDeleted, { receipt });
  await t.mutation(removal.signInDeleted, { receipt });
  expect(await owner.query(removal.unfinished, {})).toBeNull();
  await owner.mutation(account.ensure, {});
  expect(await owner.query(lists.mine, {})).toMatchObject({ lists: [] });
});

test("a restored backup does not bring an account back", async () => {
  const { t, stranger, run, counts, start } = await withAccount();
  await start();
  await run();
  await t.run(async (ctx) => {
    const accountId = await ctx.db.insert("accounts", { tokenIdentifier: "owner" });
    await ctx.db.insert("profiles", { accountId, displayName: "Leo" });
  });
  expect(await t.mutation(reapply, {})).toBe(1);
  await run();
  expect(await counts()).toMatchObject({ ...onlyTheirs, deletionLedger: 1 });
  expect(await t.mutation(reapply, {})).toBe(0);
  expect((await stranger.query(lists.mine, {})).lists).toHaveLength(1);
});

test("a backup from while an account was being deleted does not leave the rest behind", async () => {
  const { t, run, counts, ledger, start } = await withAccount();
  await start();
  // What the record says by the time that the backup is restored.
  const { _id } = (await ledger())[0]!;
  await t.run((ctx) => ctx.db.patch("deletionLedger", _id, { erasedAt: Date.now() }));
  expect(await t.mutation(reapply, {})).toBe(1);
  expect(await ledger()).toMatchObject([{ erasedAt: null }]);
  await run();
  expect(await counts()).toMatchObject({ ...onlyTheirs, deletionLedger: 1 });
  expect(await t.mutation(reapply, {})).toBe(0);
});

test("the record goes once no backup can be that old, unless something is left to do", async () => {
  const { t, owner, run, ledger, start } = await withAccount();
  await start();
  await run();
  const receipt = (await owner.query(removal.unfinished, {}))!;
  const sweep = async () => {
    await t.mutation(internal.jobs.retention.start, {});
    await run();
  };
  vi.advanceTimersByTime(91 * DAY);
  await sweep();
  expect(await ledger()).toHaveLength(1);
  await t.mutation(removal.signInDeleted, { receipt });
  await sweep();
  expect(await ledger()).toEqual([]);
});

test("it takes a sign-in from just now", async () => {
  const { t } = await withAccount();
  const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
  const jwk = { ...(await exportJWK(privateKey)), kid: "test", alg: "ES256" };
  const keys = [{ ...(await exportJWK(publicKey)), kid: "test", alg: "ES256" }];
  vi.stubEnv("TEST_AUTH_JWKS", JSON.stringify({ keys }));
  const maria = t.withIdentity({ issuer: TEST_ISSUER, subject: "maria" });
  await maria.mutation(account.ensure, {});

  const attempt = async (subject: string, minutesAgo: number) => {
    const token = await signOwnerToken(jwk, subject, minutesAgo);
    return maria.action(removal.remove, { token });
  };
  expect(await attempt("maria", 11)).toBe(false);
  // Somebody else's proof says nothing about Maria.
  expect(await attempt("leo", 0)).toBe(false);
  await maria.query(lists.mine, {});

  expect(await attempt("maria", 1)).toBe(true);
  await expect(maria.query(lists.mine, {})).rejects.toThrow("No account");
  // The answer got lost, so the browser asks again.
  expect(await attempt("maria", 1)).toBe(true);
  await expect(t.action(removal.remove, { token: "" })).rejects.toThrow("Not signed in");
});
