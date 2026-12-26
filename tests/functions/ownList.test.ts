import { expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import { randomSecret, sha256 } from "../../shared/crypto.ts";
import type { Link } from "../fixtures/leo.ts";
import { withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

/** Leo's list, and browsers in which organisers are signed in. */
async function withBrowsers() {
  const context = await withOwners();
  const { t, owner, exchange } = context;
  const signIn = async (who = owner, digest?: string) => {
    const browser = digest ?? (await sha256(randomSecret()));
    await who.mutation(api.owner.account.rememberBrowser, { digest: browser });
    return browser;
  };
  const confirm = ({ publicId }: Link, ownerDigest: string) =>
    t.mutation(internal.guest.reveals.confirm, { publicId, ownerDigest });
  /** A session that opened the link before anyone signed in. */
  const openEarlier = async (link: Link) => (await exchange(link))!;
  return { ...context, signIn, confirm, openEarlier };
}

test("organisers see nothing of their own guest link until they confirm", async () => {
  const { t, links, exchange, read, reserve, signIn, confirm, openEarlier } = await withBrowsers();
  const parent = await openEarlier(links.class);
  await reserve(links.class, parent, "Mars");
  const browser = await signIn();
  const sessions = () => t.run((ctx) => ctx.db.query("guestSessions").collect());

  const before = (await sessions()).length;
  expect(await exchange(links.family, null, browser)).toBeNull();
  expect(await sessions()).toHaveLength(before);

  expect(await confirm(links.family, browser)).toBe(true);
  const session = (await exchange(links.family, null, browser))!;
  expect(await read(links.family, session, browser)).toMatchObject({
    wishes: [{ status: "covered" }],
  });
  // It holds for the list, so its other links do not ask again.
  expect(await exchange(links.class, session, browser)).not.toBeNull();
});

test("a guest page that was already open is held back too", async () => {
  const { t, links, read, signIn, openEarlier } = await withBrowsers();
  const session = await openEarlier(links.class);
  const browser = await signIn();
  expect(await read(links.class, session, browser)).toBe("own_list");
  const poll = { publicId: links.class.publicId, sessionDigest: session, now: Date.now() };
  const version = t.query(internal.guest.lists.version, { ...poll, ownerDigest: browser });
  expect(await version).toBe("own_list");
});

test("nobody is warned without a reason", async () => {
  const { links, read, signIn, stranger, openEarlier } = await withBrowsers();
  const guest = await openEarlier(links.class);
  const leo = await openEarlier(links.leo);
  // Someone else's organiser is a guest here, and Leo's own link has nothing to spoil.
  expect(await read(links.class, guest, await signIn(stranger))).toMatchObject({ role: "guest" });
  expect(await read(links.class, guest, await sha256("unknown"))).toMatchObject({ role: "guest" });
  expect(await read(links.leo, leo, await signIn())).toMatchObject({ role: "recipient" });
});

test("every new sign-in asks again", async () => {
  const { links, read, signIn, confirm, stranger, openEarlier } = await withBrowsers();
  const session = await openEarlier(links.class);
  const first = await signIn();
  await confirm(links.class, first);
  // Opening the app again in the same browser is not a new sign-in.
  await signIn(undefined, first);
  expect(await read(links.class, session, first)).toMatchObject({ role: "guest" });
  expect(await read(links.class, session, await signIn())).toBe("own_list");

  // Neither is what one account agreed to valid after others used the browser.
  await signIn(stranger, first);
  expect(await read(links.class, session, first)).toMatchObject({ role: "guest" });
  await signIn(undefined, first);
  expect(await read(links.class, session, first)).toBe("own_list");
});

test("what an organiser agreed to does not hold for ever", async () => {
  const { t, links, read, signIn, confirm, openEarlier } = await withBrowsers();
  const session = await openEarlier(links.class);
  const browser = await signIn();
  await confirm(links.class, browser);
  vi.advanceTimersByTime(59 * 60_000);
  // Confirming twice, such as by pressing the button again, does not make it any longer.
  await confirm(links.class, browser);
  expect(await read(links.class, session, browser)).toMatchObject({ role: "guest" });
  vi.advanceTimersByTime(2 * 60_000);
  expect(await read(links.class, session, browser)).toBe("own_list");

  await confirm(links.class, browser);
  expect(await read(links.class, session, browser)).toMatchObject({ role: "guest" });
  expect(await t.run((ctx) => ctx.db.query("reveals").collect())).toHaveLength(1);
});

test("only the list's own organiser can confirm, and only while signed in", async () => {
  const { links, confirm, signIn, stranger } = await withBrowsers();
  expect(await confirm(links.class, await signIn(stranger))).toBe(false);
  expect(await confirm(links.class, await sha256("unknown"))).toBe(false);
  expect(await confirm({ publicId: "missing1", secret: "" }, await signIn())).toBe(false);
  const browser = await signIn();
  vi.advanceTimersByTime(31 * DAY);
  expect(await confirm(links.class, browser)).toBe(false);
});
