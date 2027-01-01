import { expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { SHOP_PROXY } from "../../scripts/shops.mjs";
import { ownerClient, seedLeo } from "../backend.ts";

const pages = (first: number) =>
  Array.from({ length: 15 }, (_, i) => [
    `https://www.tchibo.de/products/${first + i}/toy-train`,
    `https://www.ikea.com/de/de/p/toy-train-${10_000_000 + first + i}/`,
  ]).flat();

test("many links at once are all looked at, and no shop gets more than two requests", async () => {
  const batches = await Promise.all(
    [1, 2, 3].map(async (who) => {
      const { listId, owner } = await seedLeo();
      const client = await ownerClient(owner);
      const draftKey = crypto.randomUUID();
      const text = pages(who * 100).join("\n");
      const batchId = await client.mutation(api.owner.imports.start, { listId, draftKey, text });
      return async () => (await client.query(api.owner.imports.get, { batchId }))!.rows;
    }),
  );
  await vi.waitFor(
    async () => {
      const rows = (await Promise.all(batches.map((read) => read()))).flat();
      expect(rows.filter(({ price }) => price?.amountMinor === 1_999)).toHaveLength(90);
    },
    { timeout: 60_000, interval: 500 },
  );
  const most = await (await fetch(`${SHOP_PROXY}/most`)).json();
  expect(most).toMatchObject({ "www.tchibo.de": 2, "www.ikea.com": 2 });
}, 70_000);
