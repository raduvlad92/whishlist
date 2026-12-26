import { type APIRequestContext, expect, test } from "@playwright/test";
import { api, internal } from "../../convex/_generated/api.js";
import type { Picture } from "../../shared/pictures.ts";
import { ownerClient, ownerToken, runQuery, seedLeo } from "../backend.ts";
import { pngFile } from "../fixtures/files.ts";
import type { Link } from "../fixtures/leo.ts";

/** Real files through the real Worker. One browser engine is enough, because no page is involved. */
test.skip(({ browserName }) => browserName !== "firefox");

const origin = "http://127.0.0.1:4173";
const own = { Origin: origin, "X-Wishlist": "1" };
const signedIn = async (owner: string) => ({ Authorization: `Bearer ${await ownerToken(owner)}` });

async function upload(
  request: APIRequestContext,
  owner: string,
  data = Buffer.from(pngFile(2000, 1000)),
) {
  const headers = { ...own, ...(await signedIn(owner)), "Content-Type": "image/png" };
  return request.post("/api/pictures", { headers, data });
}

/** Gives the puzzle this picture, or takes it away. */
async function save(owner: string, listId: string, pictureId: string | null) {
  const client = await ownerClient(owner);
  const list = await client.query(api.owner.lists.get, { listId });
  const {
    id: wishId,
    revision,
    kind,
    title,
    note,
    mostWanted,
    terms,
    tags,
    options,
  } = list!.wishes[0]!;
  const wish = { kind, title, note, mostWanted, terms, tags, options };
  await client.mutation(api.owner.wishes.update, { wishId, revision, wish, pictureId });
}

const visit = async (request: APIRequestContext, link: Link) => {
  const response = await request.post("/api/guest/exchange", { headers: own, data: link });
  return (await response.json()).wishes.map((wish: { picture: Picture | null }) => wish.picture);
};

test("a picture comes out small and clean, and only on links that show it", async ({
  playwright,
}) => {
  const { listId, links, owner } = await seedLeo();
  const open = () => playwright.request.newContext({ baseURL: origin });
  const laptop = await open();
  const uploaded = await upload(laptop, owner);
  expect(uploaded.status()).toBe(200);
  const picture = await uploaded.json();
  expect(picture).toEqual({ id: expect.any(String), width: 960, height: 480 });
  await save(owner, listId, picture.id);

  const phone = await open();
  expect(await visit(phone, links.class)).toEqual([picture]);
  const at = (link: Link, size: string) =>
    `/api/guest/lists/${link.publicId}/pictures/${picture.id}/${size}`;
  const sizes = [];
  for (const size of ["large", "small"]) {
    const response = await phone.get(at(links.class, size));
    expect(response.status()).toBe(200);
    expect(response.headers()).toMatchObject({
      "content-type": "image/webp",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    const file = await response.body();
    expect(file.toString("latin1")).toMatch(/^RIFF.{4}WEBP/s);
    expect(file.toString("latin1")).not.toContain("Maria");
    sizes.push(file.length);
  }
  expect(sizes[1]).toBeLessThan(sizes[0]!);

  // Its ID alone is worth nothing.
  expect((await phone.get(at(links.family, "small"))).status()).toBe(404);
  expect((await (await open()).get(at(links.class, "small"))).status()).toBe(404);
  const mine = `/api/pictures/${picture.id}/small`;
  expect((await laptop.get(mine, { headers: await signedIn(owner) })).status()).toBe(200);
  expect((await laptop.get(mine)).status()).toBe(401);
  const stranger = (await seedLeo()).owner;
  expect((await laptop.get(mine, { headers: await signedIn(stranger) })).status()).toBe(404);

  const client = await ownerClient(owner);
  const shares = await client.query(api.owner.shares.forList, { listId });
  const { id: shareId } = shares.find(({ label }) => label === "Class parents")!;
  await client.mutation(api.owner.shares.revoke, { shareId });
  expect((await phone.get(at(links.class, "small"))).status()).toBe(404);
});

test("only an organiser can upload, and only pictures", async ({ request }) => {
  const { owner } = await seedLeo();
  const png = Buffer.from(pngFile(10, 10));
  const send = (headers: Record<string, string>, data = png) =>
    request.post("/api/pictures", { headers, data });
  const code = async (response: Awaited<ReturnType<typeof send>>) => [
    response.status(),
    (await response.json()).error.code,
  ];
  expect(await code(await send(await signedIn(owner)))).toEqual([403, "forbidden"]);
  expect(await code(await send(own))).toEqual([401, "signed_out"]);
  expect(await code(await send({ ...own, Authorization: "Bearer nonsense" }))).toEqual([
    401,
    "signed_out",
  ]);
  // Signed in, but without an account.
  expect(await code(await send({ ...own, ...(await signedIn("nobody")) }))).toEqual([
    401,
    "signed_out",
  ]);
  const text = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>");
  expect(await code(await upload(request, owner, text))).toEqual([415, "not_a_picture"]);
  const huge = Buffer.from(pngFile(4200, 4200));
  expect(await code(await upload(request, owner, huge))).toEqual([413, "too_big"]);
});

test("the clean-up deletes the files that nothing shows any more", async ({ request }) => {
  const { listId, owner } = await seedLeo();
  const { id } = await (await upload(request, owner)).json();
  await save(owner, listId, id);
  const keyOf = () => runQuery(internal.testing.inspectPicture, { pictureId: id });
  const sweep = async () => {
    const response = await request.get("/cdn-cgi/local/scheduled");
    expect(response.status()).toBe(200);
  };
  await sweep();
  expect(await keyOf()).toMatchObject({ state: "ready" });
  await save(owner, listId, null);
  await sweep();
  expect(await keyOf()).toBeNull();
});
