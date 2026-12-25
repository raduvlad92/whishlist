import { expect, test, vi } from "vitest";
import { internal } from "../../convex/_generated/api.js";
import { randomSecret, sha256 } from "../../shared/crypto.ts";
import { DAY, setup, withoutList } from "./setup.ts";

test("a link needs its secret, not just its public ID", async () => {
  const { links, exchange } = await setup();
  expect(await exchange({ ...links.class, secret: randomSecret() })).toBeNull();
  expect(await exchange({ ...links.class, secret: links.family.secret })).toBeNull();
  expect(await exchange(links.class)).not.toBeNull();
});

test("each link shows only its own options, and nothing hints at the rest", async () => {
  const { links, exchange, view } = await setup();
  const session = (await exchange(links.class))!;
  const list = await view(links.class, session);

  expect(list?.wishes[0]?.options.map(({ label }) => label)).toEqual(["Moon", "Mars"]);
  const payload = JSON.stringify(list);
  for (const secret of ["Galaxy", "galaxy", '"amountMinor":2800', "Class parents", "Family", "Grandma"]) {
    expect(payload).not.toContain(secret);
  }
  expect(await view(links.family, session)).toBeNull();
});

test("an option from another link cannot be reserved", async () => {
  const { links, exchange, reserve } = await setup();
  const session = (await exchange(links.class))!;
  expect(await reserve(links.class, session, "Galaxy")).toEqual({ outcome: "unavailable" });
});

test("reserving closes the wish on every link without saying who or which option", async () => {
  const { links, exchange, view, reserve } = await setup();
  const parent = (await exchange(links.class))!;
  const grandma = (await exchange(links.family))!;
  expect(await reserve(links.class, parent, "Mars")).toMatchObject({
    outcome: "reserved",
    receipt: { optionLabel: "Mars", price: { amountMinor: 1500, currency: "EUR" } },
  });

  expect((await view(links.class, parent))?.wishes[0]).toMatchObject({ status: "mine" });
  const covered = (await view(links.family, grandma))?.wishes[0];
  expect(covered).toMatchObject({ status: "covered" });
  expect(covered).not.toHaveProperty("receipt");
  expect(await reserve(links.family, grandma, "Galaxy")).toEqual({
    outcome: "conflict",
    code: "already_reserved",
  });
});

/**
 * Two reservations that update the same row make each other retry, and under load one of them
 * fails. Adding rows is always safe. So a reservation may update only its own wish's slot and its
 * own guest's session. The race tests cover the same thing, but depend on timing to notice.
 */
test("a reservation updates no row that another gift's reservation would also update", async () => {
  const { links, exchange, reserve, tablesUpdatedBy } = await setup();
  const session = (await exchange(links.class))!;
  const updated = await tablesUpdatedBy(async () =>
    expect(await reserve(links.class, session, "Mars")).toMatchObject({ outcome: "reserved" }),
  );
  expect(updated).toEqual(["guestSessions", "wishSlots"]);
});

test("the recipient view has no status and does not change", async () => {
  const { links, exchange, view, reserve } = await setup();
  const recipient = (await exchange(links.leo))!;
  const before = await view(links.leo, recipient);
  expect(before?.wishes[0]).not.toHaveProperty("status");

  await reserve(links.class, (await exchange(links.class))!, "Mars");

  expect(await view(links.leo, recipient)).toEqual(before);
  expect(await reserve(links.leo, recipient, "Moon")).toEqual({ outcome: "unavailable" });
});

test("a retry returns the first result, and its key cannot be used for anything else", async () => {
  const { links, exchange, reserve } = await setup();
  const session = (await exchange(links.class))!;
  const requestKey = randomSecret();
  const first = await reserve(links.class, session, "Mars", { requestKey });

  expect(await reserve(links.class, session, "Mars", { requestKey })).toEqual(first);
  expect(await reserve(links.class, session, "Moon", { requestKey })).toEqual({
    outcome: "conflict",
    code: "request_key_reused",
  });
  expect(await reserve(links.class, session, "Moon")).toEqual({
    outcome: "conflict",
    code: "already_yours",
  });
});

test("a guest still learns the result if the link is revoked before the retry", async () => {
  const { t, links, exchange, view, reserve } = await setup();
  const session = (await exchange(links.class))!;
  const requestKey = randomSecret();
  const first = await reserve(links.class, session, "Mars", { requestKey });
  await t.mutation(internal.testing.setShare, { publicId: links.class.publicId, state: "revoked" });

  const retry = await reserve(links.class, session, "Mars", { requestKey });
  expect(retry).toMatchObject({ outcome: "reserved", receipt: withoutList(first) });
  expect(await view(links.class, session)).toBeNull();
});

test("a page loaded before an option was removed cannot reserve", async () => {
  const { t, links, wishId, options, exchange, view, reserve } = await setup();
  const session = (await exchange(links.class))!;
  const seen = await view(links.class, session);
  const stale = seen?.role === "guest" ? seen.wishes[0]!.view : "";
  await t.mutation(internal.testing.removeOption, {
    publicId: links.class.publicId,
    wishId,
    optionId: options.Mars!,
  });

  const changed = { outcome: "conflict", code: "changed" };
  expect(await reserve(links.class, session, "Mars", { view: stale })).toEqual(changed);
  expect(await reserve(links.class, session, "Moon", { view: stale })).toEqual(changed);
  expect(await reserve(links.class, session, "Mars")).toEqual({ outcome: "unavailable" });
});

test("a change on one link leaves the other link's marker alone", async () => {
  const { t, links, wishId, options, exchange, view } = await setup();
  const parent = (await exchange(links.class))!;
  const before = await view(links.class, parent);
  await t.mutation(internal.testing.removeOption, {
    publicId: links.family.publicId,
    wishId,
    optionId: options.Galaxy!,
  });
  expect(await view(links.class, parent)).toEqual(before);
});

test("access ends when a link is revoked, rotated or expired, or the list closes", async () => {
  const endings = [
    { state: "revoked" as const },
    { version: 2 },
    { expiresAt: Date.now() },
    "close" as const,
  ];
  for (const ending of endings) {
    const { t, links, exchange, view, reserve, closeList } = await setup();
    const parent = (await exchange(links.class))!;
    const grandma = (await exchange(links.family))!;
    if (ending === "close") await closeList();
    else {
      await t.mutation(internal.testing.setShare, { publicId: links.class.publicId, ...ending });
    }
    expect(await view(links.class, parent)).toBeNull();
    expect(await reserve(links.class, parent, "Mars")).toEqual({ outcome: "unavailable" });
    // Other links are independent, unless the whole list is closed.
    expect((await view(links.family, grandma)) === null).toBe(ending === "close");
  }
});

test("browsing access lasts 30 days, and a reservation keeps the session alive for longer", async () => {
  const { links, exchange, view, reserve } = await setup();
  const browsing = (await exchange(links.class))!;
  const holder = (await exchange(links.class))!;
  const requestKey = randomSecret();
  const first = await reserve(links.class, holder, "Mars", { requestKey });

  vi.advanceTimersByTime(31 * DAY);

  expect(await view(links.class, browsing)).toBeNull();
  expect(await view(links.class, holder)).toBeNull();
  // The receipt outlives browsing access, and opening the link again brings the list back.
  const retry = await reserve(links.class, holder, "Mars", { requestKey });
  expect(retry).toMatchObject({ outcome: "reserved", receipt: withoutList(first) });
  expect(await exchange(links.class, holder)).toBe(holder);
  expect((await view(links.class, holder))?.wishes[0]).toMatchObject({ status: "mine" });
});

test("a browser cannot pick its own session", async () => {
  const { links, exchange } = await setup();
  const invented = await sha256("chosen by the visitor");
  expect(await exchange(links.class, invented)).not.toBe(invented);
});

test("test helpers refuse to run in production", async () => {
  const { t, links } = await setup();
  vi.stubEnv("APP_ENV", "production");
  await expect(
    t.mutation(internal.testing.setShare, { publicId: links.class.publicId, version: 9 }),
  ).rejects.toThrow("disabled");
});
