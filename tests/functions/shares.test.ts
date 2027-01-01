import type { FunctionArgs } from "convex/server";
import { expect, test, vi } from "vitest";
import { api } from "../../convex/_generated/api.js";
import { randomSecret } from "../../shared/crypto.ts";
import { selectedWishes, type Selection } from "../../shared/selection.ts";
import { LIMITS } from "../../shared/wishes.ts";
import { party, plain, plainLink, refused, refusedMore, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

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
      ...plainLink,
      listRevision: revision,
      wishes: selectedWishes(wishes, selection, null).map(({ id, revision, options }) => ({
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
  const preview = selectedWishes((await list()).wishes, selection, null);
  const shareId = await publish(selection);

  const guest = await openAs(await linkTo(shareId));
  const { wishes, title, greeting } = await guest.see();
  expect({ title, greeting }).toEqual({ title: "Leo's birthday", greeting: null });
  expect(wishes).toHaveLength(1);
  const { id, title: name, note, mostWanted, options } = preview[0]!;
  expect(wishes[0]).toMatchObject({ id, title: name, note, mostWanted, options });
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
    ...plainLink,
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
  await owner.mutation(api.owner.wishes.add, { listId, wish: simpleWish("A football") });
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

test("an idea can be put on a link and taken off again without opening the link", async () => {
  const { links, openAs, owner, listId, list, puzzle, stranger } = await withLinks();
  const wishId = await owner.mutation(api.owner.wishes.add, {
    listId,
    wish: simpleWish("A football"),
  });
  const { revision } = (await list()).wishes.find(({ id }) => id === wishId)!;
  // The newest link comes first.
  const link = (await owner.query(api.owner.shares.forList, { listId })).at(-1);
  const shareId = link!.id;
  const show = (shown: boolean) =>
    owner.mutation(api.owner.shares.showWish, { shareId, wishId, revision, shown });
  const parent = await openAs(links.class);
  const titles = async () => (await parent.see()).wishes.map(({ title }) => title);
  const before = await titles();

  await show(true);
  expect(await titles()).toEqual([...before, "A football"]);
  // The rest of what the link shows stays as it was.
  const part = (await owner.query(api.owner.shares.forList, { listId })).at(-1)!.ideas;
  expect(part).toEqual([...link!.ideas, { wishId, options: 1, offers: 0 }]);
  await show(false);
  expect(await titles()).toEqual(before);

  const args = { shareId, wishId: wishId as string, revision, shown: true };
  const attempt = (changes: Partial<typeof args>, who = owner) =>
    who.mutation(api.owner.shares.showWish, { ...args, ...changes });
  await expect(attempt({ revision: revision + 1 })).rejects.toMatchObject(refused("conflict"));
  await expect(attempt({}, stranger)).rejects.toMatchObject(refused("not_found"));
  await expect(attempt({ wishId: listId })).rejects.toMatchObject(refused("not_found"));
  // Showing an idea shows all of it.
  const { id, revision: current, options } = await puzzle();
  await attempt({ wishId: id, revision: current });
  expect((await parent.see()).wishes[0]!.options).toHaveLength(options.length);
});

test("a list has at most ten working links", async () => {
  const { pick, publish, owner, listId } = await withLinks();
  const moon = await pick("Moon");
  for (let i = 3; i < LIMITS.linksPerList; i++) await publish(moon);
  await expect(publish(moon)).rejects.toMatchObject(refusedMore("linksPerList"));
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

test("a greeting reaches everyone who opens the link, and nobody else", async () => {
  const { links, pick, approve, publish, linkTo, openAs, owner } = await withLinks();
  const greeting = "  Thank you all!\nLeo loves space.  ";
  const shareId = await publish(await pick("Moon"), { greeting });
  const guest = await openAs(await linkTo(shareId));
  const before = await guest.see();
  expect(before.greeting).toBe("Thank you all!\nLeo loves space.");
  expect((await (await openAs(links.family)).see()).greeting).toBeNull();

  const save = async (changed: string) => {
    const approval = { ...(await approve(await pick("Moon"))), greeting: changed };
    await owner.mutation(api.owner.shares.update, { shareId, ...approval });
  };
  await save("See you on Sunday.");
  const after = await guest.see();
  expect(after.greeting).toBe("See you on Sunday.");
  // Pages that are already open notice it by this.
  expect(after.marker).not.toBe(before.marker);
  await save("   ");
  expect((await guest.see()).greeting).toBeNull();
  const tooLong = "x".repeat(LIMITS.greetingLength + 1);
  await expect(save(tooLong)).rejects.toMatchObject(refused("invalid"));
});

test("a link can have a language, which guests can also see change", async () => {
  const { links, pick, approve, publish, linkTo, openAs, owner } = await withLinks();
  // Links from before there were languages leave it to the browser.
  expect((await (await openAs(links.family)).see()).language).toBeNull();
  const shareId = await publish(await pick("Moon"), { language: "de" });
  const guest = await openAs(await linkTo(shareId));
  const before = await guest.see();
  expect(before.language).toBe("de");

  const approval = await approve(await pick("Moon"));
  await owner.mutation(api.owner.shares.update, { shareId, ...approval, language: "ro" });
  const after = await guest.see();
  const translation = { ...before.translation, language: "ro" };
  const marker = expect.any(String);
  expect(after).toEqual({ ...before, language: "ro", translation, marker });
  expect(after.marker).not.toBe(before.marker);
  expect(await owner.query(api.owner.shares.get, { shareId })).toMatchObject({ language: "ro" });
});

test("a link stops working after its last day, until the organiser extends it", async () => {
  const context = await withLinks();
  const { links, pick, approve, publish, linkTo, openAs, exchange, reserve, view, mine } = context;
  const { owner, listId } = context;
  const expiresAt = Date.now() + DAY;
  const shareId = await publish(await pick("Moon", "Mars"), { expiresAt });
  const link = await linkTo(shareId);
  const { session, see } = await openAs(link);
  await reserve(link, session, "Moon");
  // When it ends is between the organiser and the link.
  expect(JSON.stringify(await see())).not.toContain(String(expiresAt));

  vi.setSystemTime(expiresAt - 1);
  expect(await view(link, session)).not.toBeNull();
  vi.setSystemTime(expiresAt);
  expect(await view(link, session)).toBeNull();
  expect(await exchange(link)).toBeNull();
  expect(await reserve(link, session, "Mars")).toEqual({ outcome: "unavailable" });
  expect(await mine(session)).toMatchObject([{ optionLabel: "Moon", state: "reserved" }]);
  expect(await view(links.family, (await exchange(links.family))!)).not.toBeNull();
  expect(await owner.query(api.owner.shares.forList, { listId })).toContainEqual(
    expect.objectContaining({ id: shareId, expiresAt }),
  );

  const extend = async (later: number | null) => {
    const approval = { ...(await approve(await pick("Moon", "Mars"))), expiresAt: later };
    await owner.mutation(api.owner.shares.update, { shareId, ...approval });
  };
  for (const wrong of [expiresAt, Date.now(), Date.now() + 0.5, 0, -1]) {
    await expect(extend(wrong)).rejects.toMatchObject(refused("invalid"));
  }
  await extend(Date.now() + DAY);
  expect((await view(link, session))?.wishes).toMatchObject([{ status: "mine" }]);
  await extend(null);
  vi.setSystemTime(expiresAt + 20 * DAY);
  expect(await exchange(link)).not.toBeNull();
});
