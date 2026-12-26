import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { servicePaths } from "../../shared/contracts.ts";
import { randomSecret } from "../../shared/crypto.ts";
import { type Picture, PICTURES_PER_DAY } from "../../shared/pictures.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../../shared/serviceToken.ts";
import { type Link, withTelescope } from "../fixtures/leo.ts";
import { editable, party, plainLink, refused, simpleWish, withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const { lists, shares, wishes } = api.owner;
const { begin, finish, find } = internal.owner.pictures;
const HOUR = DAY / 24;
const MINUTE = HOUR / 60;
const SIZE = { width: 960, height: 720, bytes: 90_000 };

/** Leo's list with a telescope that only the family and Leo know about. */
async function withPictures() {
  const context = await withOwners(withTelescope);
  const { t, owner, list, exchange, view } = context;
  type Person = typeof owner;

  const start = async (person = owner) => {
    const begun = await person.mutation(begin, {});
    if (typeof begun === "string") throw new Error(begun);
    return begun;
  };
  const upload = async (person: Person = owner): Promise<Picture & { key: string }> => {
    const { pictureId, key } = await start(person);
    const picture = await t.mutation(finish, { pictureId, ...SIZE });
    return { ...picture!, key };
  };
  /** What the form does. `position` is that of the idea on the list. */
  const save = async (position: number, pictureId?: string | null) => {
    const { id: wishId, revision, ...wish } = (await list()).wishes[position]!;
    return owner.mutation(wishes.update, { wishId, revision, wish: editable(wish), pictureId });
  };
  const shownTo = async (link: Link, session: string) =>
    (await view(link, session))?.wishes.map(({ picture }) => picture);
  const open = (link: Link, sessionDigest: string, pictureId: string) =>
    t.query(internal.guest.pictures.find, {
      publicId: link.publicId,
      sessionDigest,
      pictureId,
      now: Date.now(),
    });
  const session = async (link: Link) => (await exchange(link))!;
  const states = () =>
    t.run(async (ctx) => {
      return (await ctx.db.query("pictures").collect()).map(({ state }) => state);
    });
  /** One run of the Worker's clean-up. Returns the keys of the files that it deleted. */
  const sweep = async () => {
    const deleted: string[] = [];
    for (let gone: string[] = []; ;) {
      const next = await t.mutation(internal.jobs.pictures.sweep, { gone });
      if (next.length === 0) return deleted;
      deleted.push(...next.map(({ key }) => key));
      gone = next.map(({ id }) => id);
    }
  };
  const run = async () => {
    for (let round = 0; round < 60; round++) {
      vi.advanceTimersByTime(1);
      await t.finishInProgressScheduledFunctions();
    }
  };
  const steps = { start, upload, save, shownTo, open, session, states, sweep, run };
  return { ...context, ...steps };
}
const PUZZLE = 0;
const TELESCOPE = 1;

test("a picture is on every link that shows the idea, and on no other", async () => {
  const { links, upload, save, list, shownTo, open, session } = await withPictures();
  const { key, ...picture } = await upload();
  await save(TELESCOPE, picture.id);
  expect((await list()).wishes.map((wish) => wish.picture)).toEqual([null, picture]);

  const [parent, grandma, leo] = [
    await session(links.class),
    await session(links.family),
    await session(links.leo),
  ];
  expect(await shownTo(links.class, parent)).toEqual([null]);
  expect(await shownTo(links.family, grandma)).toEqual([null, picture]);
  expect(await shownTo(links.leo, leo)).toEqual([null, picture]);

  expect(await open(links.family, grandma, picture.id)).toEqual({ key });
  expect(await open(links.leo, leo, picture.id)).toEqual({ key });
  // T04: someone who somehow knows its ID still doesn't get it.
  expect(await open(links.class, parent, picture.id)).toBeNull();
  expect(await open(links.family, parent, picture.id)).toBeNull();
  expect(await open(links.family, grandma, "nonsense")).toBeNull();
  expect(await open(links.family, grandma, (await list()).id)).toBeNull();
});

test("a link that ends takes the pictures with it, at once", async () => {
  const context = await withPictures();
  const { t, owner, links, upload, save, open, session, closeList } = context;
  const { id } = await upload();
  await save(PUZZLE, id);
  const shareOf = (link: Link) =>
    t.run(async (ctx) =>
      (await ctx.db.query("shares").collect()).find(({ publicId }) => publicId === link.publicId),
    );
  const parent = await session(links.class);
  const grandma = await session(links.family);
  const leo = await session(links.leo);
  expect(await open(links.class, parent, id)).not.toBeNull();

  await owner.mutation(shares.revoke, { shareId: (await shareOf(links.class))!._id });
  expect(await open(links.class, parent, id)).toBeNull();
  expect(await open(links.family, grandma, id)).not.toBeNull();
  // Whoever has the old address of a link that got a new one.
  await owner.action(shares.rotate, { shareId: (await shareOf(links.family))!._id, version: 1 });
  expect(await open(links.family, grandma, id)).toBeNull();
  expect(await open(links.leo, leo, id)).not.toBeNull();
  await closeList();
  expect(await open(links.leo, leo, id)).toBeNull();
  // The organiser can still look at the list.
  expect(await owner.query(find, { pictureId: id })).not.toBeNull();
});

test("only its owner can use a picture", async () => {
  const { t, owner, stranger, start, upload, save, list } = await withPictures();
  const { pictureId } = await start();
  const mine = await upload();
  const theirs = await upload(stranger);
  expect(await owner.query(find, { pictureId: mine.id })).toEqual({ key: mine.key });
  for (const [person, pictureId] of [
    [stranger, mine.id],
    [owner, theirs.id],
    [t, mine.id],
  ] as const) {
    expect(await person.query(find, { pictureId })).toBeNull();
  }
  await expect(save(PUZZLE, theirs.id)).rejects.toMatchObject(refused("picture_gone"));
  // Not finished yet, or nothing of the kind.
  for (const id of [pictureId, "nonsense", (await list()).id]) {
    await expect(save(TELESCOPE, id)).rejects.toMatchObject(refused("picture_gone"));
  }
  expect(await t.mutation(begin, {})).toBe("signed_out");
  const newcomer = t.withIdentity({ tokenIdentifier: "newcomer" });
  expect(await newcomer.mutation(begin, {})).toBe("signed_out");
});

test("a new idea can start with a picture", async () => {
  const { owner, listId, list, upload } = await withPictures();
  const { key: _, ...picture } = await upload();
  await owner.mutation(wishes.add, {
    listId,
    wish: simpleWish("Kite"),
    pictureId: picture.id,
  });
  await owner.mutation(wishes.add, { listId, wish: simpleWish("Ball") });
  const [, , kite, ball] = (await list()).wishes;
  expect([kite!.picture, ball!.picture]).toEqual([picture, null]);
  const broken = { listId, wish: simpleWish("Lamp"), pictureId: "nonsense" };
  await expect(owner.mutation(wishes.add, broken)).rejects.toMatchObject(refused("picture_gone"));
  expect((await list()).wishes).toHaveLength(4);
});

test("a picture that is replaced, removed or on a withdrawn idea is gone for everyone", async () => {
  const context = await withPictures();
  const { owner, links, list, upload, save, open, session, shownTo, sweep, withdrawPuzzle } =
    context;
  const parent = await session(links.class);
  const [first, second, third] = [await upload(), await upload(), await upload()];
  await save(PUZZLE, first.id);
  // Saving something else leaves it alone.
  await save(PUZZLE);
  await save(PUZZLE, first.id);
  expect(await open(links.class, parent, first.id)).not.toBeNull();

  await save(PUZZLE, second.id);
  expect(await open(links.class, parent, first.id)).toBeNull();
  expect(await owner.query(find, { pictureId: first.id })).toBeNull();
  expect(await sweep()).toEqual([first.key]);

  await save(PUZZLE, null);
  expect(await shownTo(links.class, parent)).toEqual([null]);
  expect(await open(links.class, parent, second.id)).toBeNull();
  await save(PUZZLE, third.id);
  await withdrawPuzzle();
  expect(await open(links.class, parent, third.id)).toBeNull();
  expect(await sweep()).toEqual([second.key, third.key]);
  expect((await list()).wishes).toHaveLength(1);
});

test("guests notice a new picture, and nobody has to be asked about it", async () => {
  const { t, links, upload, save, session } = await withPictures();
  const parent = await session(links.class);
  const access = { publicId: links.class.publicId, sessionDigest: parent, ownerDigest: null };
  const version = () => t.query(internal.guest.lists.version, { ...access, now: Date.now() });
  const before = await version();
  await save(PUZZLE, (await upload()).id);
  expect(await version()).not.toEqual(before);
});

test("what never became part of an idea goes by itself, but not too early", async () => {
  const { t, start, upload, save, states, sweep } = await withPictures();
  await save(PUZZLE, (await upload()).id);
  const unused = await upload();
  const failed = await start();
  vi.advanceTimersByTime(HOUR - MINUTE);
  expect(await sweep()).toEqual([]);
  vi.advanceTimersByTime(2 * MINUTE);
  expect(await sweep()).toEqual([failed.key]);
  // If it ends after all, nobody may be told that it can be used.
  expect(await t.mutation(finish, { pictureId: failed.pictureId, ...SIZE })).toBeNull();
  vi.advanceTimersByTime(23 * HOUR - 2 * MINUTE);
  expect(await sweep()).toEqual([]);
  vi.advanceTimersByTime(2 * MINUTE);
  expect(await sweep()).toEqual([unused.key]);
  expect(await states()).toEqual(["used"]);
  await expect(save(TELESCOPE, unused.id)).rejects.toMatchObject(refused("picture_gone"));
  vi.advanceTimersByTime(400 * DAY);
  expect(await sweep()).toEqual([]);
});

test("a picture is not forgotten while its files may still be there", async () => {
  const { t, upload, save, states } = await withPictures();
  const [first, second] = [await upload(), await upload()];
  await save(PUZZLE, first.id);
  await save(PUZZLE, null);
  const sweep = (gone: string[]) => t.mutation(internal.jobs.pictures.sweep, { gone });
  // The Worker asked, and then never came back.
  expect(await sweep([])).toEqual([{ id: first.id, key: first.key }]);
  expect(await sweep([])).toEqual([{ id: first.id, key: first.key }]);
  expect(await sweep([first.id, second.id, "nonsense"])).toEqual([]);
  expect(await states()).toEqual(["ready"]);
});

test("a clean-up that does not get to its end is noticed", async () => {
  const { t, upload, save, sweep } = await withPictures();
  const attention = () => t.query(internal.health.attention, { now: Date.now() });
  await sweep();
  vi.advanceTimersByTime(2 * HOUR);
  expect(await attention()).toEqual([]);
  await save(PUZZLE, (await upload()).id);
  await save(PUZZLE, null);
  for (let hour = 0; hour < 28; hour += 4) {
    await t.mutation(internal.jobs.pictures.sweep, { gone: [] });
    vi.advanceTimersByTime(4 * HOUR);
  }
  expect(await attention()).toEqual(["overdue_jobs"]);
  await sweep();
  expect(await attention()).toEqual([]);
});

test("an upload that ends while the account is being deleted goes with it", async () => {
  const { t, start, sweep, run } = await withPictures();
  const { pictureId, key } = await start();
  await t.mutation(internal.jobs.deletion.begin, { tokenIdentifier: "owner" });
  expect(await t.mutation(finish, { pictureId, ...SIZE })).not.toBeNull();
  await run();
  expect(await sweep()).toEqual([key]);
  await run();
  const [removal] = await t.run((ctx) => ctx.db.query("deletionLedger").collect());
  expect(removal!.erasedAt).not.toBeNull();
});

test("an account is only gone once its files are", async () => {
  const context = await withPictures();
  const { t, owner, stranger, start, upload, save, states, sweep, run, open, links } = context;
  const grandma = await context.session(links.family);
  const attached = await upload();
  await save(PUZZLE, attached.id);
  const unused = await upload();
  const theirs = await upload(stranger);
  const unfinished = await start();
  const ledger = async () => (await t.run((ctx) => ctx.db.query("deletionLedger").collect()))[0]!;

  await t.mutation(internal.jobs.deletion.begin, { tokenIdentifier: "owner" });
  expect(await open(links.family, grandma, attached.id)).toBeNull();
  expect(await owner.query(find, { pictureId: unused.id })).toBeNull();
  await run();
  // An upload was still running, and its files may come at any moment.
  expect(await t.mutation(finish, { pictureId: unfinished.pictureId, ...SIZE })).toBeNull();
  expect(await t.run((ctx) => ctx.db.query("wishes").collect())).toEqual([]);
  expect((await ledger()).erasedAt).toBeNull();

  expect((await sweep()).sort()).toEqual([attached.key, unused.key].sort());
  await run();
  expect((await ledger()).erasedAt).toBeNull();
  vi.advanceTimersByTime(HOUR);
  expect(await sweep()).toEqual([unfinished.key]);
  await run();
  expect((await ledger()).erasedAt).not.toBeNull();
  expect(await states()).toEqual(["ready"]);
  expect(await stranger.query(find, { pictureId: theirs.id })).toEqual({ key: theirs.key });
});

test("nobody can upload without end, and uploads can be switched off", async () => {
  const { owner, stranger, start, upload, save } = await withPictures();
  for (let count = 0; count < PICTURES_PER_DAY; count++) await start();
  expect(await owner.mutation(begin, {})).toBe("too_many_pictures");
  const theirs = await upload(stranger);
  vi.advanceTimersByTime(DAY + MINUTE);
  const mine = await upload();

  vi.stubEnv("PAUSED", "pictures");
  expect(await owner.mutation(begin, {})).toBe("pictures_paused");
  // Whatever is already there still works.
  await save(PUZZLE, mine.id);
  expect(await stranger.query(find, { pictureId: theirs.id })).not.toBeNull();
});

test("through the Worker, everyone is who they are signed in as", async () => {
  const key = { id: "test", secret: randomSecret() };
  vi.stubEnv("SERVICE_KEYS", JSON.stringify({ [key.id]: key.secret }));
  const { t, owner, stranger, links, session, save } = await withPictures();
  const call = async (person: Pick<typeof t, "fetch">, path: string, payload: object = {}) => {
    const body = JSON.stringify(payload);
    const headers = { [SERVICE_TOKEN_HEADER]: await signServiceToken(key, path, body) };
    const response = await person.fetch(path, { method: "POST", headers, body });
    return { status: response.status, body: await response.json() };
  };
  const { beginPicture, finishPicture, ownPicture, guestPicture, sweepPictures } = servicePaths;
  const signedOut = { status: 401, body: { error: { code: "signed_out" } } };
  const unavailable = { status: 404, body: { error: { code: "unavailable" } } };
  expect(await call(t, beginPicture)).toEqual(signedOut);
  const { body: begun } = await call(owner, beginPicture);
  const { pictureId } = begun;
  const finished = { pictureId, ...SIZE };
  expect(await call(t, finishPicture, { ...finished, width: 0 })).toMatchObject({ status: 400 });
  expect(await call(t, finishPicture, finished)).toEqual({
    status: 200,
    body: { id: pictureId, width: 960, height: 720 },
  });
  expect(await call(t, finishPicture, finished)).toEqual(unavailable);
  expect(await call(owner, ownPicture, { pictureId })).toEqual({
    status: 200,
    body: { key: begun.key },
  });
  expect(await call(stranger, ownPicture, { pictureId })).toEqual(unavailable);

  await save(PUZZLE, pictureId);
  const sessionDigest = await session(links.class);
  const visit = { publicId: links.class.publicId, sessionDigest, pictureId };
  expect((await call(t, guestPicture, visit)).status).toBe(200);
  const other = { ...visit, sessionDigest: "x".repeat(43) };
  expect(await call(t, guestPicture, other)).toEqual(unavailable);

  await save(PUZZLE, null);
  const swept = await call(t, sweepPictures, { gone: [] });
  expect(swept.body).toEqual({ pictures: [{ id: pictureId, key: begun.key }] });
  vi.stubEnv("PAUSED", "pictures");
  expect(await call(owner, beginPicture)).toMatchObject({ status: 409 });
});

/** Next year's list with everything from this one, and a link to it. */
async function withCopy() {
  const context = await withPictures();
  const { owner, listId, list, upload, save } = context;
  const picture = await upload();
  await save(PUZZLE, picture.id);
  const { title, occasionDate } = party;
  const wishIds = (await list()).wishes.map((wish) => wish.id);
  const args = { listId, draftKey: "copy", title, occasionDate, wishIds };
  const copyId = await owner.mutation(lists.copy, args);
  const copy = async () => (await owner.query(lists.get, { listId: copyId }))!;
  const { revision: listRevision, wishes: copied } = await copy();
  const { id: wishId, revision, options } = copied[PUZZLE]!;
  const shareId = await owner.action(shares.publish, {
    listId: copyId,
    draftKey: "link",
    role: "guest",
    label: "Class",
    ...plainLink,
    listRevision,
    wishes: [{ wishId, revision, optionIds: options.map(({ id }) => id), offerIds: [] }],
  });
  const { publicId, secret } = await owner.action(shares.reveal, { shareId });
  const removeFromCopy = async () => {
    const { id: wishId, revision } = (await copy()).wishes[PUZZLE]!;
    await owner.mutation(wishes.withdraw, { wishId, revision });
  };
  return { ...context, picture, copy, copyLink: { publicId, secret: secret! }, removeFromCopy };
}

test("a copied list has the same pictures, each for its own guests", async () => {
  const { links, picture, list, copy, copyLink, open, session } = await withCopy();
  const { key, ...shown } = picture;
  expect((await copy()).wishes.map((wish) => wish.picture)).toEqual([shown, null]);
  const [parent, guest] = [await session(links.class), await session(copyLink)];
  expect(await open(links.class, parent, picture.id)).toEqual({ key });
  expect(await open(copyLink, guest, picture.id)).toEqual({ key });
  expect(await open(copyLink, parent, picture.id)).toBeNull();
  expect((await list()).wishes[PUZZLE]!.picture).toEqual(shown);
});

test("files stay until the last idea with them is gone", async () => {
  const context = await withCopy();
  const { links, picture, copyLink, save, states, open, session, sweep, removeFromCopy } = context;
  const [parent, guest] = [await session(links.class), await session(copyLink)];
  await save(PUZZLE, null);
  expect(await open(links.class, parent, picture.id)).toBeNull();
  expect(await open(copyLink, guest, picture.id)).not.toBeNull();
  vi.advanceTimersByTime(30 * DAY);
  expect(await sweep()).toEqual([]);
  expect(await states()).toEqual(["used"]);
  await removeFromCopy();
  expect(await sweep()).toEqual([picture.key]);
  expect(await states()).toEqual([]);
});

const { mine, add, update, remove } = api.owner.privateIdeas;
const SCARF = {
  profileName: "Grandma",
  title: "Scarf",
  details: "",
  price: null,
  url: "",
  note: null,
  date: null,
  tags: [],
};

test("a private idea can have a picture, and share it with a copy on a list", async () => {
  const { owner, stranger, listId, list, upload, sweep } = await withPictures();
  const { key, ...picture } = await upload();
  const ideaId = await owner.mutation(add, { idea: SCARF, pictureId: picture.id });
  const saved = async () => (await owner.query(mine, {})).ideas[0]!;
  expect((await saved()).picture).toEqual(picture);
  // Saving something else leaves it alone.
  await owner.mutation(update, { ideaId, revision: 1, idea: { ...SCARF, details: "Red" } });
  expect((await saved()).picture).toEqual(picture);
  expect(await stranger.query(find, { pictureId: picture.id })).toBeNull();

  await owner.mutation(wishes.add, { listId, wish: simpleWish("Scarf"), pictureId: picture.id });
  await owner.mutation(update, { ideaId, revision: 2, idea: SCARF, pictureId: null });
  expect((await saved()).picture).toBeNull();
  expect(await sweep()).toEqual([]);
  expect((await list()).wishes.at(-1)!.picture).toEqual(picture);

  const second = await upload();
  await owner.mutation(update, { ideaId, revision: 3, idea: SCARF, pictureId: second.id });
  await owner.mutation(remove, { ideaId, revision: 4 });
  expect(await sweep()).toEqual([second.key]);
  expect(await owner.query(find, { pictureId: picture.id })).toEqual({ key });
});

test("no link leads to the picture of a private idea", async () => {
  const { owner, links, upload, open, session } = await withPictures();
  const { id: pictureId } = await upload();
  await owner.mutation(add, { idea: SCARF, pictureId });
  for (const link of Object.values(links)) {
    expect(await open(link, await session(link), pictureId)).toBeNull();
  }
});

test("a picture from before they could be shared is recognised as used", async () => {
  const { t, upload, save, list, states, sweep, open, session, links } = await withPictures();
  const old = await upload();
  await save(PUZZLE, old.id);
  const wishId = (await list()).wishes[PUZZLE]!.id;
  await t.run(async (ctx) => {
    const id = ctx.db.normalizeId("pictures", old.id)!;
    await ctx.db.patch("pictures", id, { state: "ready", wishId });
  });
  expect(await open(links.class, await session(links.class), old.id)).not.toBeNull();
  vi.advanceTimersByTime(2 * DAY);
  expect(await sweep()).toEqual([]);
  expect(await states()).toEqual(["used"]);
});

test("a cover is for everyone who can open the list, and a copy takes it along", async () => {
  const context = await withPictures();
  const { owner, stranger, listId, links, list, upload, open, session, view, sweep } = context;
  const { key, ...cover } = await upload();
  const { title, profileName, currency, occasionDate, theme } = await list();
  const fields = { title, profileName, currency, occasionDate, theme };
  const change = async (coverId?: string | null, person = owner) =>
    person.mutation(lists.update, {
      listId,
      revision: (await list()).revision,
      list: fields,
      ...(coverId !== undefined && { coverId }),
    });
  const [parent, leo] = [await session(links.class), await session(links.leo)];
  const markerOf = async () => (await view(links.class, parent))!.marker;
  const before = await markerOf();
  expect((await view(links.class, parent))!.cover).toBeNull();
  expect(await open(links.class, parent, cover.id)).toBeNull();
  await expect(change((await upload(stranger)).id)).rejects.toMatchObject(refused("picture_gone"));
  await expect(change(cover.id, stranger)).rejects.toMatchObject(refused("not_found"));

  await change(cover.id);
  expect((await list()).cover).toEqual(cover);
  // Pages that are open hear about it.
  const after = await markerOf();
  expect(after).not.toBe(before);
  for (const [link, person] of [
    [links.class, parent],
    [links.leo, leo],
  ] as const) {
    expect((await view(link, person))!.cover).toEqual(cover);
    expect(await open(link, person, cover.id)).toEqual({ key });
  }
  // This one opened another link.
  expect(await open(links.family, parent, cover.id)).toBeNull();
  // Saving something else leaves it alone, and tells nobody anything.
  await change();
  expect((await list()).cover).toEqual(cover);
  expect(await markerOf()).toBe(after);
  vi.advanceTimersByTime(30 * DAY);
  await sweep();
  expect(await owner.query(find, { pictureId: cover.id })).toEqual({ key });

  const args = { listId, draftKey: "copy", title: "Next year", occasionDate: null, wishIds: [] };
  const copyId = await owner.mutation(lists.copy, args);
  await change(null);
  expect((await list()).cover).toBeNull();
  expect(await sweep()).toEqual([]);
  const copy = (await owner.query(lists.get, { listId: copyId }))!;
  expect(copy.cover).toEqual(cover);
  await owner.mutation(lists.update, {
    listId: copyId,
    revision: copy.revision,
    list: { ...fields, title: copy.title },
    coverId: null,
  });
  expect(await sweep()).toEqual([key]);
});
