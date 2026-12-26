import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { servicePaths } from "../../shared/contracts.ts";
import { randomSecret, sha256 } from "../../shared/crypto.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../../shared/serviceToken.ts";
import { party, plainLink, refused, withOwners } from "./owners.ts";

const { account, lists, removal, shares } = api.owner;

async function withSwitches() {
  const key = { id: "test", secret: randomSecret() };
  vi.stubEnv("SERVICE_KEYS", JSON.stringify({ [key.id]: key.secret }));
  vi.stubEnv("SUPPORT_OPERATORS", '["vera"]');
  const context = await withOwners();
  const { t, owner, list, listId } = context;
  const pause = (setting: string) => vi.stubEnv("PAUSED", setting);
  /** What the Worker does. */
  const call = async (path: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    const headers = { [SERVICE_TOKEN_HEADER]: await signServiceToken(key, path, body) };
    const response = await t.fetch(path, { method: "POST", headers, body });
    return { status: response.status, body: (await response.json()) as unknown };
  };
  const publish = async (draftKey: string) => {
    const { revision: listRevision, wishes } = await list();
    const { id: wishId, revision, options } = wishes[0]!;
    return owner.action(shares.publish, {
      listId,
      draftKey,
      role: "guest",
      label: "Neighbours",
      ...plainLink,
      listRevision,
      wishes: [{ wishId, revision, optionIds: [options[0]!.id], offerIds: [] }],
    });
  };
  const newcomer = t.withIdentity({ tokenIdentifier: "newcomer" });
  const operator = t.withIdentity({ subject: "vera", tokenIdentifier: "clerk|vera" });
  const attention = () => t.query(internal.health.attention, { now: Date.now() });
  return { ...context, pause, call, publish, newcomer, operator, attention };
}

const paused = { status: 503, body: { error: { code: "paused" } } };

test("while everything is switched off, guests can neither see nor change anything", async () => {
  const { t, links, exchange, pause, call } = await withSwitches();
  const sessionDigest = (await exchange(links.class))!;
  const visit = { publicId: links.class.publicId, sessionDigest, ownerDigest: null };
  expect((await call(servicePaths.list, visit)).status).toBe(200);

  pause("everything");
  expect(await call(servicePaths.list, visit)).toEqual(paused);
  const entry = {
    publicId: links.class.publicId,
    secretDigest: await sha256(links.class.secret),
    sessionDigest: null,
    freshSessionDigest: await sha256(randomSecret()),
    ownerDigest: null,
  };
  expect(await call(servicePaths.exchange, entry)).toEqual(paused);
  expect(await call(servicePaths.receipts, { sessionDigest })).toEqual(paused);
  // Not even that a request failed. A backup may be replacing the tables right now.
  const failure = { requestId: "a-request", route: "GET /api/receipts" };
  expect(await call(servicePaths.failure, failure)).toEqual(paused);
  expect(await t.run((ctx) => ctx.db.query("failures").collect())).toEqual([]);

  pause("");
  expect((await call(servicePaths.list, visit)).status).toBe(200);
});

test("while everything is switched off, organisers are told so", async () => {
  const { owner, newcomer, listId, pause } = await withSwitches();
  pause("everything");
  const attempts = [
    owner.query(lists.mine, {}),
    owner.query(lists.get, { listId }),
    owner.query(shares.forList, { listId }),
    owner.mutation(account.ensure, {}),
    newcomer.mutation(account.ensure, {}),
    owner.mutation(lists.create, { draftKey: "new", list: party, wishes: [] }),
    owner.action(removal.remove, { token: "any" }),
  ];
  for (const attempt of attempts) await expect(attempt).rejects.toMatchObject(refused("paused"));
});

test("whoever looks after the app can still work, and is reminded", async () => {
  const { links, operator, call, pause, attention } = await withSwitches();
  expect(await attention()).toEqual([]);
  pause("everything links");
  expect(await attention()).toEqual(["paused"]);
  expect(await call(servicePaths.health, {})).toEqual({
    status: 200,
    body: { attention: ["paused"] },
  });
  expect(await operator.query(api.support.desk.overview, {})).toMatchObject({
    pauses: ["everything", "links"],
  });
  const { publicId } = links.class;
  await operator.mutation(api.support.desk.suspend, { publicId });
});

test("without new links, the ones that exist go on working", async () => {
  const { owner, links, openAs, reserve, publish, pause, attention } = await withSwitches();
  const shareId = await publish("before");
  pause("links");
  await expect(publish("after")).rejects.toMatchObject(refused("links_paused"));
  // The answer of the first attempt may have got lost.
  expect(await publish("before")).toBe(shareId);
  await owner.action(shares.rotate, { shareId, version: 1 });
  await owner.mutation(shares.revoke, { shareId });
  const { session } = await openAs(links.class);
  expect(await reserve(links.class, session, "Mars")).toMatchObject({ outcome: "reserved" });
  // Somebody decided this for longer, so there is nothing to look into.
  expect(await attention()).toEqual([]);
});

test("without new accounts, everyone who has one goes on", async () => {
  const { t, owner, newcomer, pause } = await withSwitches();
  const accounts = () => t.run((ctx) => ctx.db.query("accounts").collect());
  const before = await accounts();
  pause("accounts");
  await expect(newcomer.mutation(account.ensure, {})).rejects.toMatchObject(refused("full"));
  expect(await accounts()).toEqual(before);
  await owner.mutation(account.ensure, {});
  await owner.mutation(lists.create, { draftKey: "new", list: party, wishes: [] });

  pause("");
  await newcomer.mutation(account.ensure, {});
  expect(await accounts()).toHaveLength(before.length + 1);
});
