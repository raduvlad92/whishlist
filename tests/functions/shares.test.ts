import type { FunctionArgs } from "convex/server";
import { expect, test } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { party, plain, refused, withOwners } from "./owners.ts";

type NewShare = FunctionArgs<typeof api.owner.shares.publish>;

/** Leo's organiser, with what the sharing screens do. */
async function withLinks() {
  const context = await withOwners();
  const { owner, list, listId } = context;

  /** Options of the puzzle by label, without any of their shop links. */
  const pick = async (...labels: string[]): Promise<Selection> => {
    const [puzzle] = (await list()).wishes;
    return puzzle!.options.filter(({ label }) => labels.includes(label)).map(({ id }) => id);
  };
  /** What the form sends once the organiser has seen the preview. */
  const approve = async (selection: Selection, label = "Neighbours") => {
    const { revision, wishes } = await list();
    return {
      label,
      listRevision: revision,
      wishes: selectedWishes(wishes, selection).map(({ id, revision, options }) => ({
        wishId: id,
        revision,
        optionIds: options.map((option) => option.id),
        offerIds: options.flatMap(({ offers }) => offers.map((offer) => offer.id)),
      })),
    };
  };
  const publish = async (selection: Selection, changes: Partial<NewShare> = {}) =>
    owner.action(api.owner.shares.publish, {
      listId,
      draftKey: randomSecret(),
      role: "guest",
      ...(await approve(selection)),
      ...changes,
    });
  const linkTo = async (shareId: string) => {
    const { publicId, secret } = await owner.action(api.owner.shares.reveal, { shareId });
    return { publicId, secret: secret! };
  };
  return { ...context, pick, approve, publish, linkTo };
}

test("a published link shows exactly what the preview showed", async () => {
  const { list, pick, publish, linkTo, openAs, owner } = await withLinks();
  const selection = await pick("Moon", "Galaxy");
  const preview = selectedWishes((await list()).wishes, selection);
  const shareId = await publish(selection);

  const guest = await openAs(await linkTo(shareId));
  const { wishes, title, greeting } = await guest.see();
  expect({ title, greeting }).toEqual({ title: "Leo's birthday", greeting: null });
  expect(wishes).toHaveLength(1);
  const { kind: _kind, revision: _revision, kindLocked: _locked, ...shown } = preview[0]!;
  expect(wishes[0]).toMatchObject(shown);
  expect(await owner.query(api.owner.shares.get, { shareId })).toMatchObject({
    label: "Neighbours",
    state: "active",
    selection,
  });
  // The organiser's name for the link stays with the organiser.
  expect(JSON.stringify(await guest.see())).not.toContain("Neighbours");
});

test("a new list opens to guests with its first link", async () => {
  const { stranger, exchange, view } = await withLinks();
  const draft = { draftKey: "draft-1", list: party, wishes: ["A football"] };
  const listId = await stranger.mutation(api.owner.lists.create, draft);
  const saved = (await stranger.query(api.owner.lists.get, { listId }))!;
  const { id: wishId, revision, options } = saved.wishes[0]!;
  const shareId = await stranger.action(api.owner.shares.publish, {
    listId,
    draftKey: "link-1",
    role: "recipient",
    label: "Leo",
    listRevision: saved.revision,
    wishes: [{ wishId, revision, optionIds: [options[0]!.id], offerIds: [] }],
  });
  const { publicId, secret } = await stranger.action(api.owner.shares.reveal, { shareId });
  const link = { publicId, secret: secret! };
  const seen = await view(link, (await exchange(link))!);
  expect(seen).toMatchObject({ role: "recipient", wishes: [{ title: "A football" }] });
});

test("pressing the button twice makes one link", async () => {
  const { pick, publish, linkTo, owner, listId } = await withLinks();
  const draftKey = randomSecret();
  const first = await publish(await pick("Moon"), { draftKey });
  const link = await linkTo(first);
  expect(await publish(await pick("Moon"), { draftKey })).toBe(first);
  expect(await linkTo(first)).toEqual(link);
  // Leo's list starts with three.
  expect(await owner.query(api.owner.shares.forList, { listId })).toHaveLength(4);
});

test("nothing is published that the organiser has not just seen", async () => {
  const { approve, pick, publish, owner, listId, list, editPuzzle } = await withLinks();
  const moon = await pick("Moon");
  const seen = await approve(moon);
  const puzzle = seen.wishes[0]!;
  const football = { kind: "exact" as const, title: "A football", note: null };
  await owner.mutation(api.owner.wishes.add, { listId, wish: { ...football, options: [plain] } });
  const otherOption = (await list()).wishes[1]!.options[0]!.id;

  const invalid = [
    { wishes: [] },
    { wishes: [puzzle, puzzle] },
    { wishes: [{ ...puzzle, optionIds: [] }] },
    { wishes: [{ ...puzzle, optionIds: [otherOption] }] },
    { label: "  " },
  ];
  for (const changes of invalid) {
    await expect(publish(moon, changes)).rejects.toMatchObject(refused("invalid"));
  }
  await editPuzzle(() => ({ title: "Any space puzzle" }));
  await expect(publish(moon, { wishes: seen.wishes })).rejects.toMatchObject(refused("conflict"));
  await owner.mutation(api.owner.lists.update, { listId, revision: 1, list: party });
  await expect(publish(moon, { listRevision: 1 })).rejects.toMatchObject(refused("conflict"));
  expect(await owner.query(api.owner.shares.forList, { listId })).toHaveLength(3);
});

test("a list has at most ten working links", async () => {
  const { pick, publish, owner, listId } = await withLinks();
  const moon = await pick("Moon");
  for (let i = 3; i < LIMITS.linksPerList; i++) await publish(moon);
  await expect(publish(moon)).rejects.toMatchObject(refused("limit"));
  const [first] = await owner.query(api.owner.shares.forList, { listId });
  await owner.mutation(api.owner.shares.revoke, { shareId: first!.id });
  await publish(moon);
});

test("nobody else can see, change or copy a link", async () => {
  const { t, stranger, pick, approve, publish, listId, linkTo } = await withLinks();
  const shareId = await publish(await pick("Moon"));
  const before = await linkTo(shareId);
  const approval = await approve(await pick("Moon"));

  expect(await stranger.query(api.owner.shares.get, { shareId })).toBeNull();
  expect(await stranger.query(api.owner.shares.forList, { listId })).toEqual([]);
  const share = { listId, draftKey: "x", role: "guest" as const, ...approval };
  const attempts = [
    () => stranger.action(api.owner.shares.publish, share),
    () => stranger.action(api.owner.shares.reveal, { shareId }),
    () => stranger.action(api.owner.shares.rotate, { shareId, version: 1 }),
    () => stranger.mutation(api.owner.shares.update, { shareId, ...approval }),
    () => stranger.mutation(api.owner.shares.revoke, { shareId }),
  ];
  for (const attempt of attempts) {
    await expect(attempt()).rejects.toMatchObject(refused("not_found"));
  }
  await expect(t.action(api.owner.shares.reveal, { shareId })).rejects.toThrow("Not signed in");
  expect(await linkTo(shareId)).toEqual(before);
});

test("a replaced link locks out everyone who had the old one, but not from their gifts", async () => {
  const context = await withLinks();
  const { links, pick, publish, linkTo, openAs, exchange, view, reserve, mine, owner } = context;
  const shareId = await publish(await pick("Moon", "Mars"));
  const old = await linkTo(shareId);
  const { session } = await openAs(old);
  await reserve(old, session, "Moon");
  await owner.action(api.owner.shares.rotate, { shareId, version: 1 });

  expect(await view(old, session)).toBeNull();
  expect(await exchange(old)).toBeNull();
  expect(await mine(session)).toMatchObject([{ optionLabel: "Moon", state: "reserved" }]);
  const fresh = await linkTo(shareId);
  expect(fresh.secret).not.toBe(old.secret);
  expect((await (await openAs(fresh)).see()).wishes).toMatchObject([{ status: "covered" }]);
  expect((await (await openAs(links.family)).see()).wishes).toHaveLength(1);

  // A second tab that still shows the old version must not replace the link again by accident.
  const again = owner.action(api.owner.shares.rotate, { shareId, version: 1 });
  await expect(again).rejects.toMatchObject(refused("conflict"));
  expect(await linkTo(shareId)).toEqual(fresh);
});

test("turning off one link leaves the others and the gifts alone", async () => {
  const context = await withLinks();
  const { t, links, pick, publish, linkTo, openAs, exchange, view, reserve, mine, owner } = context;
  const shareId = await publish(await pick("Moon", "Mars"));
  const link = await linkTo(shareId);
  const { session } = await openAs(link);
  const grandma = await openAs(links.family);
  await reserve(link, session, "Moon");

  await owner.mutation(api.owner.shares.revoke, { shareId });
  await owner.mutation(api.owner.shares.revoke, { shareId });
  expect(await view(link, session)).toBeNull();
  expect(await exchange(link, session)).toBeNull();
  expect(await reserve(link, session, "Mars")).toEqual({ outcome: "unavailable" });
  expect(await mine(session)).toMatchObject([{ optionLabel: "Moon", state: "reserved" }]);
  expect((await grandma.see()).wishes).toMatchObject([{ status: "covered" }]);

  const reveal = owner.action(api.owner.shares.reveal, { shareId });
  await expect(reveal).rejects.toMatchObject(refused("not_found"));
  expect(await t.run((ctx) => ctx.db.query("shareSecrets").collect())).toEqual([]);
});

test("changing what a link shows affects that link only", async () => {
  const context = await withLinks();
  const { links, pick, approve, publish, linkTo, openAs, owner, editPuzzle } = context;
  const shareId = await publish(await pick("Moon"));
  const guest = await openAs(await linkTo(shareId));
  const parent = await openAs(links.class);
  const labels = async ({ see }: typeof guest) =>
    (await see()).wishes[0]?.options.map(({ label }) => label);

  await editPuzzle(({ options }) => ({
    options: [...options, { ...plain, label: "Saturn" }],
  }));
  const before = await guest.see();
  const save = async (...names: string[]) =>
    owner.mutation(api.owner.shares.update, { shareId, ...(await approve(await pick(...names))) });
  // Saving without a change must not look like one to guests.
  await save("Moon");
  expect(await guest.see()).toEqual(before);

  await save("Mars", "Saturn");
  expect(await labels(guest)).toEqual(["Mars", "Saturn"]);
  expect((await guest.see()).marker).not.toBe(before.marker);
  expect(await labels(parent)).toEqual(["Moon", "Mars"]);
});
