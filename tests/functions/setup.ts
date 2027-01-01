/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import type { FunctionArgs } from "convex/server";
import { afterEach, beforeEach, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import type { TakeResult } from "../../convex/guest/attempts.ts";
import schema from "../../convex/schema.ts";
import type { CommitmentAction } from "../../shared/commitments.ts";
import type { Receipt } from "../../shared/contracts.ts";
import { randomSecret, sha256 } from "../../shared/crypto.ts";
import { issueLinks, leo, type Link } from "../fixtures/leo.ts";

const modules = import.meta.glob("../../convex/**/*.ts");
export const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.stubEnv("APP_ENV", "test");
  // No test may ask a real shop for anything. See lookups.test.ts for shops that are not real.
  vi.stubEnv("PAUSED", "shops");
  vi.stubEnv("LINK_KEYS", JSON.stringify([{ id: "test", secret: randomSecret() }]));
  vi.useFakeTimers();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

/** What a guest who reserved something still has once they can't open the list any more. */
export function withoutList(result: TakeResult) {
  if (result.outcome !== "reserved") throw new Error("Could not reserve");
  return { ...result.receipt, offers: [], listTitle: null };
}

type Fixture = {
  wishes: FunctionArgs<typeof internal.testing.seedList>["wishes"];
  shares: typeof leo.shares;
};

/** Leo's list in a simulated backend, and what guests can do with it. */
export async function setup(fixture: Fixture = leo) {
  const t = convexTest(schema, modules);
  const { shares, ...list } = { ...leo, ...fixture };
  const { links, rows } = await issueLinks(shares);
  const { listId, wishes } = await t.mutation(internal.testing.seedList, {
    ...list,
    ownerToken: "owner",
    shares: rows,
  });
  const { id: wishId, options } = wishes[0]!;

  /** `ownerDigest` stands for a browser in which an organiser is signed in. */
  const exchange = async (
    link: Link,
    sessionDigest: string | null = null,
    ownerDigest: string | null = null,
  ) => {
    const freshSessionDigest = await sha256(randomSecret());
    const result = await t.mutation(internal.guest.sessions.exchange, {
      publicId: link.publicId,
      secretDigest: await sha256(link.secret),
      sessionDigest,
      freshSessionDigest,
      ownerDigest,
    });
    if (result === "own_list") return null;
    return result && (result.usesFreshSession ? freshSessionDigest : sessionDigest!);
  };
  const read = (link: Link, sessionDigest: string, ownerDigest: string | null = null) =>
    t.query(internal.guest.lists.view, {
      publicId: link.publicId,
      sessionDigest,
      ownerDigest,
      language: null,
      preferred: null,
      now: Date.now(),
    });
  const view = async (link: Link, sessionDigest: string) => {
    const list = await read(link, sessionDigest);
    if (list === "own_list") throw new Error("Only organisers are warned");
    return list;
  };
  const reserve = async (
    link: Link,
    sessionDigest: string,
    label: string,
    overrides: { requestKey?: string; view?: string } = {},
  ) => {
    const seen = await view(link, sessionDigest);
    const token = seen?.role === "guest" ? seen.wishes[0]?.view : undefined;
    return t.mutation(internal.guest.reservations.reserve, {
      publicId: link.publicId,
      sessionDigest,
      wishId,
      optionId: options[label]!,
      view: token ?? "none",
      requestKey: randomSecret(),
      ...overrides,
    });
  };
  const change = (
    sessionDigest: string,
    { id, revision }: Receipt,
    action: CommitmentAction,
    requestKey = randomSecret(),
  ) =>
    t.mutation(internal.guest.receipts.change, {
      sessionDigest,
      receiptId: id,
      action,
      revision,
      requestKey,
    });
  const leaveName = (sessionDigest: string, { id: receiptId }: Receipt, name: string | null) =>
    t.mutation(internal.guest.receipts.name, { sessionDigest, receiptId, name });
  const mine = async (sessionDigest: string) => {
    const now = Date.now();
    const args = { sessionDigest, language: "en" as const, now };
    return (await t.query(internal.guest.receipts.mine, args)).receipts;
  };

  /** Makes a private link for the gift, and returns its secret. */
  const issue = async (sessionDigest: string, { id: receiptId }: Receipt) => {
    const secret = randomSecret();
    const secretDigest = await sha256(secret);
    const args = { sessionDigest, receiptId, secretDigest };
    return (await t.mutation(internal.guest.recovery.issue, args)) && secret;
  };
  /** Opens a private link, and returns the session of the browser if that worked. */
  const recover = async (
    secret: string,
    sessionDigest: string | null = null,
    requestKey = randomSecret(),
  ) => {
    const freshSessionDigest = await sha256(randomSecret());
    const entry = await t.mutation(internal.guest.recovery.recover, {
      secretDigest: await sha256(secret),
      requestKey,
      sessionDigest,
      freshSessionDigest,
    });
    return entry && (entry.usesFreshSession ? freshSessionDigest : sessionDigest!);
  };

  /** What the organiser's own button does. */
  const closeList = () =>
    t
      .withIdentity({ tokenIdentifier: "owner" })
      .mutation(api.owner.lists.close, { listId, archive: false });

  /** The tables of the rows that an action updated. Rows it added are not counted. */
  const tablesUpdatedBy = async (action: () => Promise<unknown>) => {
    const everyRow = () =>
      t.run(async (ctx) => {
        const rows: { id: string; table: string; content: string }[] = [];
        for (const table of Object.keys(schema.tables) as (keyof typeof schema.tables)[]) {
          for (const row of await ctx.db.query(table).collect()) {
            const content = JSON.stringify(row, (_, v) => (typeof v === "bigint" ? `${v}` : v));
            rows.push({ id: row._id, table, content });
          }
        }
        return rows;
      });
    const before = await everyRow();
    await action();
    const after = new Map((await everyRow()).map(({ id, content }) => [id, content]));
    const updated = before.filter(({ id, content }) => after.get(id) !== content);
    return updated.map(({ table }) => table).sort();
  };

  return {
    t,
    links,
    listId,
    wishId,
    wishes,
    options,
    exchange,
    read,
    view,
    reserve,
    change,
    mine,
    leaveName,
    issue,
    recover,
    closeList,
    tablesUpdatedBy,
  };
}
