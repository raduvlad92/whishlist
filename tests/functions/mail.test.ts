import { beforeEach, expect, test, vi } from "vitest";
import { api, internal } from "../../convex/_generated/api.js";
import {
  type MailReply,
  type MailRequest,
  type MyGifts,
  type Receipt,
  servicePaths,
} from "../../shared/contracts.ts";
import { randomSecret, sha256 } from "../../shared/crypto.ts";
import { readGiftAddress } from "../../shared/mail.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../../shared/serviceToken.ts";
import { withTelescope } from "../fixtures/leo.ts";
import { withOwners } from "./owners.ts";
import { DAY } from "./setup.ts";

const HOUR = DAY / 24;
const MARIA = "maria@example.com";

beforeEach(() => vi.setSystemTime("2027-03-10T12:00:00Z"));

type Mail = {
  key: string;
  to: string[];
  from: string;
  subject: string;
  text: string;
  html: string;
};

/** Leo's list, somebody who chose Mars, and a company that delivers emails. */
async function withMail() {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const key = { id: "test", secret: randomSecret() };
  vi.stubEnv("SERVICE_KEYS", JSON.stringify({ [key.id]: key.secret }));
  vi.stubEnv("RESEND_KEY", "secret");
  vi.stubEnv("MAIL_FROM", "Wishlist <gifts@wishlist.example>");
  vi.stubEnv("APP_URL", "https://wishlist.example");

  /** Everything that was handed over, also what was refused. */
  const handed: Mail[] = [];
  const service = { answer: (): Response => Response.json({ id: "1" }) };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.resend.com/emails");
    const headers = new Headers(init.headers);
    expect(headers.get("Authorization")).toBe("Bearer secret");
    handed.push({ key: headers.get("Idempotency-Key"), ...JSON.parse(String(init.body)) });
    return service.answer();
  });
  const linkIn = ({ text }: Mail) => readGiftAddress(text.match(/my-gifts#(\S+)/)![1]!);

  const context = await withOwners(withTelescope);
  const { t, links, exchange, reserve } = context;
  /** What the Worker does. */
  const call = async <T>(path: string, payload: unknown) => {
    const body = JSON.stringify(payload);
    const headers = { [SERVICE_TOKEN_HEADER]: await signServiceToken(key, path, body) };
    const response = await t.fetch(path, { method: "POST", headers, body });
    return { status: response.status, body: (await response.json()) as T };
  };
  const take = async (label = "Mars") => {
    const session = (await exchange(links.class))!;
    const result = await reserve(links.class, session, label);
    if (result.outcome !== "reserved") throw new Error("Could not reserve");
    return { session, receipt: result.receipt };
  };
  type Gift = { session: string; receipt: Receipt };
  const change = ({ session, receipt }: Gift, request: MailRequest) =>
    call<MailReply & { error?: { code: string } }>(servicePaths.mail, {
      receiptId: receipt.id,
      sessionDigest: session,
      request,
    });
  const leave = (
    gift: Gift,
    overrides: { address?: string; remind?: boolean; key?: string } = {},
  ) => {
    const { address = MARIA, remind = false, key: requestKey = randomSecret() } = overrides;
    return change(gift, { action: "leave", address, remind, language: "en", requestKey });
  };
  const sendAgain = (gift: Gift) =>
    change(gift, { action: "send", language: "de", requestKey: randomSecret() });
  const ask = (reference: string, address = MARIA, action: "send" | "forget" = "send") =>
    call<object>(servicePaths.ask, { address, reference, action });
  const mailOf = async (session: string | null) =>
    (await call<MyGifts>(servicePaths.receipts, { sessionDigest: session })).body;

  /** Lets time pass, with everything that was planned for it. */
  const wait = async (time: number) => {
    vi.advanceTimersByTime(time);
    for (let round = 0; round < 15; round++) {
      await t.finishInProgressScheduledFunctions();
      vi.advanceTimersByTime(1);
    }
    await t.finishInProgressScheduledFunctions();
  };
  const contacts = () => t.run((ctx) => ctx.db.query("contacts").collect());
  const outbox = () => t.run((ctx) => ctx.db.query("outbox").collect());
  const attention = () => t.query(internal.health.attention, { now: Date.now() });
  const extras = { service, handed, linkIn, call, take, leave, sendAgain, ask, mailOf, wait };
  return { ...context, ...extras, changeMail: change, contacts, outbox, attention };
}

const down = () => Response.json({ name: "application_error" }, { status: 500 });

test("a guest gets a private link by email, and it opens the gift in another browser", async () => {
  const { take, leave, handed, linkIn, recover, mine } = await withMail();
  const gift = await take();
  expect(gift.receipt.mail).toEqual({ isOn: true, canRemind: true, contact: null });

  const { body } = await leave(gift);
  expect(body.state).toBe("sent");
  expect(body.receipt.mail.contact).toEqual({
    address: "m…@example.com",
    reference: expect.stringMatching(/^[0-9A-Z]{8}$/),
    remindAt: null,
  });
  expect(handed).toHaveLength(1);
  const [mail] = handed;
  expect(mail).toMatchObject({ to: [MARIA], from: "Wishlist <gifts@wishlist.example>" });
  expect(mail!.subject).toBe("Your private link to your gift");
  expect(mail!.text).toContain("On 10 March 2027");

  const { secret, reference } = linkIn(mail!);
  expect(reference).toBe(body.receipt.mail.contact!.reference);
  const laptop = (await recover(secret!))!;
  expect((await mine(laptop)).map(({ optionLabel }) => optionLabel)).toEqual(["Mars"]);
  // Like any other private link.
  expect(await recover(secret!)).toBeNull();
});

test("an email never says what was chosen, or whose list it is on", async () => {
  const { take, leave, wait, handed } = await withMail();
  await leave(await take(), { remind: true });
  await wait(2 * DAY);
  expect(handed.map(({ subject }) => subject)).toEqual([
    "Your private link to your gift",
    "Do you have the gift yet?",
  ]);
  for (const mail of handed) expect(JSON.stringify(mail)).not.toMatch(/Leo|puzzle|Mars|Vlad/i);
});

test("we keep neither the address nor the link in a form that anyone can read", async () => {
  const { t, take, leave, handed, linkIn } = await withMail();
  await leave(await take());
  const { secret } = linkIn(handed[0]!);
  const everything = await t.run(async (ctx) =>
    JSON.stringify([
      await ctx.db.query("contacts").collect(),
      await ctx.db.query("outbox").collect(),
      await ctx.db.query("recoveries").collect(),
      await ctx.db.system.query("_scheduled_functions").collect(),
    ]),
  );
  expect(everything).toContain(await sha256(secret!));
  expect(everything).not.toContain(secret);
  expect(everything).not.toMatch(/maria|example\.com/i);
  // Not even a plain digest, which anyone could compare with that of an address they know.
  expect(everything).not.toContain(await sha256(MARIA));
});

test("asking again because the answer got lost sends nothing a second time", async () => {
  const { take, leave, wait, handed, contacts } = await withMail();
  const gift = await take();
  const key = randomSecret();
  const first = await leave(gift, { key });
  expect(await leave(gift, { key })).toEqual(first);
  await wait(HOUR);
  expect(handed).toHaveLength(1);
  expect(await contacts()).toHaveLength(1);
});

test("if nobody takes the email, it is tried again with the same key and the same text", async () => {
  const { service, take, leave, wait, handed, outbox } = await withMail();
  service.answer = () => {
    throw new TypeError("fetch failed");
  };
  const gift = await take();
  expect((await leave(gift)).body.state).toBe("waiting");
  service.answer = down;
  await wait(HOUR / 60);
  expect(await outbox()).toMatchObject([
    { state: "waiting", attempts: 2, problem: "application_error" },
  ]);
  service.answer = () => Response.json({ id: "1" });
  await wait(HOUR / 6);
  await wait(DAY);

  expect(handed).toHaveLength(3);
  expect(new Set(handed.map((mail) => JSON.stringify(mail))).size).toBe(1);
  expect(await outbox()).toMatchObject([{ state: "sent", attempts: 3, problem: null }]);
});

test("a link that arrives late still works for a day", async () => {
  const { service, take, leave, wait, handed, linkIn, recover } = await withMail();
  service.answer = down;
  await leave(await take());
  // One attempt after the other, up to more than five hours.
  for (const minutes of [1, 10, 60]) await wait((minutes * HOUR) / 60);
  service.answer = () => Response.json({ id: "1" });
  await wait(4 * HOUR);
  await wait(23 * HOUR);
  const { secret } = linkIn(handed.at(-1)!);
  expect(await recover(secret!)).not.toBeNull();
});

test("an email that nobody takes is given up before it could be sent twice", async () => {
  const { service, take, leave, wait, handed, outbox, attention } = await withMail();
  service.answer = down;
  await leave(await take());
  const start = Date.now();
  for (const minutes of [1, 10]) await wait((minutes * HOUR) / 60);
  expect(await attention()).toEqual([]);
  await wait(HOUR);
  expect(await attention()).toEqual(["mail_failing"]);
  for (const hours of [4, 10]) await wait(hours * HOUR);
  expect(handed).toHaveLength(6);
  await wait(HOUR / 60);
  expect(Date.now() - start).toBeLessThan(16 * HOUR);
  expect(await outbox()).toMatchObject([{ state: "failed", problem: "application_error" }]);
  await wait(3 * DAY);
  expect(handed).toHaveLength(6);
});

test("an address that does not exist is not tried again, and can be corrected", async () => {
  const { service, take, leave, wait, handed, contacts, attention } = await withMail();
  service.answer = () => Response.json({ name: "validation_error" }, { status: 422 });
  const gift = await take();
  expect((await leave(gift, { address: "maria@exmaple.com" })).body.state).toBe("failed");
  await wait(DAY / 2);
  expect(handed).toHaveLength(1);
  expect(await attention()).toEqual([]);

  service.answer = () => Response.json({ id: "1" });
  expect((await leave(gift)).body.state).toBe("sent");
  expect(handed.map(({ to }) => to[0])).toEqual(["maria@exmaple.com", MARIA]);
  expect(await contacts()).toHaveLength(1);
});

test("an attempt that broke off half-way is made up for", async () => {
  const { t, take, leave, wait, handed, outbox } = await withMail();
  await leave(await take());
  const [mail] = await outbox();
  await t.run((ctx) => ctx.db.patch("outbox", mail!._id, { state: "waiting", attempts: 0 }));
  const attempt = { id: mail!._id, attempt: 0, digest: "x".repeat(43), isCrowded: false };
  expect(await t.mutation(internal.mail.outbox.begin, attempt)).not.toBeNull();
  // Nobody else makes the same attempt.
  expect(await t.mutation(internal.mail.outbox.begin, attempt)).toBeNull();
  await wait(HOUR / 60);
  expect(handed).toHaveLength(2);
  expect(await outbox()).toMatchObject([{ state: "sent" }]);
});

test("another link goes to the address that we know, in the language of the page", async () => {
  const { take, leave, sendAgain, change, handed } = await withMail();
  const gift = await take();
  expect((await sendAgain(gift)).status).toBe(404);
  await leave(gift);
  expect((await sendAgain(gift)).body.state).toBe("sent");
  expect(handed[1]).toMatchObject({
    to: [MARIA],
    subject: "Dein privater Link zu deinem Geschenk",
  });
  expect(handed[1]!.text).toContain("Am 10. März 2027");
  expect(handed[1]!.key).not.toBe(handed[0]!.key);

  await change(gift.session, gift.receipt, "release");
  expect((await sendAgain(gift)).status).toBe(404);
});

test("only whoever has the gift can leave an address or read it", async () => {
  const { links, exchange, take, leave, changeMail, contacts, handed } = await withMail();
  const { receipt } = await take();
  const session = (await exchange(links.class))!;
  expect((await leave({ session, receipt })).status).toBe(404);
  expect((await changeMail({ session, receipt }, { action: "forget" })).status).toBe(404);
  expect(await contacts()).toEqual([]);
  expect(handed).toEqual([]);
});

test("nobody can fill a mailbox", async () => {
  const { t, take, leave, sendAgain, change, wait, handed, ask, attention } = await withMail();
  const gift = await take();
  const first = await leave(gift);
  for (let i = 0; i < 4; i++) expect((await sendAgain(gift)).body.state).toBe("sent");
  const refusal = { status: 429, body: { error: { code: "too_many_mails" } } };
  expect(await sendAgain(gift)).toEqual(refusal);
  await ask(first.body.receipt.mail.contact!.reference);
  await wait(1);
  expect(handed).toHaveLength(5);

  for (let i = 0; i < 5; i++) {
    expect((await leave(gift, { address: `other${i}@example.com` })).body.state).toBe("sent");
  }
  expect(await leave(gift, { address: "one.more@example.com" })).toEqual(refusal);

  // Choosing something again in another browser does not start over.
  await change(gift.session, gift.receipt, "release");
  const other = await take();
  expect(await leave(other)).toEqual(refusal);

  // What everyone together can send is limited as well.
  const [row] = await t.run((ctx) => ctx.db.query("outbox").collect());
  const { _id, _creationTime, ...copy } = row!;
  await t.run(async (ctx) => {
    for (let i = 0; i < 80; i++) {
      await ctx.db.insert("outbox", { ...copy, sessionId: null, recipient: String(i) });
    }
  });
  expect(await leave(other, { address: "one.more@example.com" })).toEqual(refusal);
  expect(await attention()).toEqual(["mail_failing"]);
  await wait(DAY);
  expect((await leave(other)).body.state).toBe("sent");
});

test("whoever lost their browser can ask for a link, and strangers learn nothing", async () => {
  const { take, leave, wait, ask, handed, linkIn, recover } = await withMail();
  const { body } = await leave(await take());
  const { reference } = body.receipt.mail.contact!;
  const answers = [
    await ask(reference),
    await ask(reference, "leo@example.com"),
    await ask("00000000"),
  ];
  expect(answers).toEqual(Array(3).fill({ status: 200, body: {} }));
  await wait(1);
  expect(handed.map(({ to }) => to[0])).toEqual([MARIA, MARIA]);
  expect(await recover(linkIn(handed[1]!).secret!)).not.toBeNull();
});

test("a gift that the organiser cancelled can still be looked up by email", async () => {
  const { t, owner, listId, take, leave, wait, ask, handed, linkIn, recover, mine } =
    await withMail();
  const { body } = await leave(await take());
  await owner.mutation(api.coordination.gifts.reveal, { listId });
  await t.run(async (ctx) => {
    const [gift] = await ctx.db.query("commitments").collect();
    await ctx.db.patch("commitments", gift!._id, { state: "cancelled" });
  });
  await ask(body.receipt.mail.contact!.reference);
  await wait(1);
  const laptop = (await recover(linkIn(handed[1]!).secret!))!;
  expect(await mine(laptop)).toMatchObject([{ state: "cancelled" }]);
});

test("the address can be deleted without giving up the gift, with it or without it", async () => {
  const { take, leave, changeMail, ask, wait, contacts, mine, handed } = await withMail();
  const gift = await take();
  await leave(gift);
  const { body } = await changeMail(gift, { action: "forget" });
  expect(body).toMatchObject({ state: null, receipt: { state: "reserved" } });
  expect(body.receipt.mail.contact).toBeNull();
  expect(await contacts()).toEqual([]);

  const again = await leave(gift);
  const { reference } = again.body.receipt.mail.contact!;
  await ask(reference, "leo@example.com", "forget");
  expect(await contacts()).toHaveLength(1);
  await ask(reference, MARIA, "forget");
  expect(await contacts()).toEqual([]);
  expect(await mine(gift.session)).toHaveLength(1);
  await ask(reference);
  await wait(1);
  expect(handed).toHaveLength(2);
});

test("letting go of the gift deletes the address, and nothing is sent any more", async () => {
  const { service, take, leave, wait, change, contacts, outbox, handed } = await withMail();
  service.answer = down;
  const gift = await take();
  await leave(gift, { remind: true });
  await change(gift.session, gift.receipt, "release");
  expect(await contacts()).toEqual([]);
  service.answer = () => Response.json({ id: "1" });
  await wait(3 * DAY);
  expect(handed).toHaveLength(1);
  expect(await outbox()).toMatchObject([{ state: "dropped" }]);
});

test("a reminder comes once, two days later, and only for those who want one", async () => {
  const { take, leave, wait, handed, mine, linkIn, recover } = await withMail();
  const gift = await take();
  const { body } = await leave(gift, { remind: true });
  expect(body.receipt.mail).toMatchObject({
    canRemind: false,
    contact: { remindAt: expect.any(Number) },
  });
  await wait(2 * DAY - HOUR);
  expect(handed).toHaveLength(1);
  await wait(HOUR);
  expect(handed).toHaveLength(2);
  expect(handed[1]!.subject).toBe("Do you have the gift yet?");
  expect(await recover(linkIn(handed[1]!).secret!)).not.toBeNull();
  // There is no second one to ask for.
  expect((await mine(gift.session))[0]!.mail.canRemind).toBe(false);
  await wait(30 * DAY);
  expect(handed).toHaveLength(2);
});

test("a reminder can be asked for later, and turned down again", async () => {
  const { take, leave, changeMail, wait, handed } = await withMail();
  const gift = await take();
  await leave(gift);
  const on = await changeMail(gift, { action: "remind", on: true });
  expect(on.body.receipt.mail.contact!.remindAt).toBeGreaterThanOrEqual(Date.now() + 2 * DAY - 1);
  await wait(DAY);
  const off = await changeMail(gift, { action: "remind", on: false });
  expect(off.body.receipt.mail).toMatchObject({ canRemind: true, contact: { remindAt: null } });
  await changeMail(gift, { action: "remind", on: true });
  // The first one would have been now.
  await wait(DAY);
  expect(handed).toHaveLength(1);
  await wait(DAY);
  expect(handed).toHaveLength(2);
});

test("there is no reminder for what is done, or for a day that has passed", async () => {
  const { t, listId, take, leave, wait, change, closeList, handed, outbox, mine } =
    await withMail();
  const setOccasion = (occasionDate: string | null) =>
    t.run((ctx) => ctx.db.patch("lists", listId, { occasionDate }));
  const gift = await take();
  await leave(gift, { remind: true });
  const bought = await change(gift.session, gift.receipt, "confirm");
  await wait(2 * DAY);
  expect(handed).toHaveLength(1);
  expect((await outbox()).map(({ state }) => state)).toEqual(["sent", "dropped"]);
  if (bought.outcome !== "changed") throw new Error("Could not confirm");
  const back = await change(gift.session, bought.receipt, "undo");
  if (back.outcome !== "changed") throw new Error("Could not undo");

  // The party is tomorrow, so it would come too late. On the day itself is fine.
  await setOccasion("2027-03-13");
  expect((await mine(gift.session))[0]!.mail.canRemind).toBe(false);
  await leave(gift, { remind: true });
  await setOccasion("2027-03-14");
  const { body } = await leave(gift, { remind: true });
  expect(body.receipt.mail.contact!.remindAt).not.toBeNull();
  // The date was moved after they had asked for it.
  await setOccasion("2027-03-13");
  await wait(2 * DAY);
  await setOccasion(null);
  await leave(gift, { remind: true });
  await closeList();
  await wait(2 * DAY);
  expect(handed.map(({ subject }) => subject)).toEqual(Array(4).fill(handed[0]!.subject));
});

test("there is no reminder for a part of a contribution, because nobody buys one", async () => {
  const { t, links, exchange, view, wishes, leave } = await withMail();
  const session = (await exchange(links.family))!;
  const wish = (await view(links.family, session))!.wishes[1]!;
  const pledged = await t.mutation(internal.guest.pledges.make, {
    publicId: links.family.publicId,
    sessionDigest: session,
    wishId: wishes[1]!.id,
    amountMinor: 2_000,
    view: "view" in wish ? wish.view : "",
    requestKey: randomSecret(),
  });
  if (pledged.outcome !== "reserved") throw new Error("Could not pledge");
  expect(pledged.receipt.mail.canRemind).toBe(false);
  const { body } = await leave({ session, receipt: pledged.receipt }, { remind: true });
  expect(body.receipt.mail.contact!.remindAt).toBeNull();
});

test("while emails are switched off, nothing is lost and addresses can be deleted", async () => {
  const context = await withMail();
  const { service, take, leave, sendAgain, changeMail, ask, mailOf, wait } = context;
  const { handed, contacts, attention } = context;
  service.answer = down;
  const gift = await take();
  const { body } = await leave(gift);
  const { reference } = body.receipt.mail.contact!;
  vi.stubEnv("PAUSED", "mail");
  const { receipts, canAsk } = await mailOf(gift.session);
  expect(canAsk).toBe(false);
  expect(receipts[0]!.mail).toMatchObject({ isOn: false, canRemind: false, contact: {} });
  const refusal = { status: 409, body: { error: { code: "mail_paused" } } };
  expect(await leave(gift)).toEqual(refusal);
  expect(await sendAgain(gift)).toEqual(refusal);
  expect(await ask(reference)).toEqual(refusal);
  service.answer = () => Response.json({ id: "1" });
  for (const minutes of [1, 10, 60]) await wait((minutes * HOUR) / 60);
  expect(handed).toHaveLength(1);
  // Whoever switched them off knows about it.
  expect(await attention()).toEqual([]);

  vi.stubEnv("PAUSED", "");
  await wait(4 * HOUR);
  expect(handed).toHaveLength(2);
  vi.stubEnv("PAUSED", "mail");
  expect((await ask(reference, "leo@example.com", "forget")).status).toBe(200);
  expect((await changeMail(gift, { action: "forget" })).body.receipt.mail.contact).toBeNull();
  expect(await contacts()).toEqual([]);
});

test("without an account at Resend, nobody is offered an email", async () => {
  const { take, leave, mailOf } = await withMail();
  vi.stubEnv("RESEND_KEY", "");
  const gift = await take();
  expect(gift.receipt.mail).toEqual({ isOn: false, canRemind: false, contact: null });
  expect((await leave(gift)).status).toBe(409);
  expect(await mailOf(null)).toEqual({ receipts: [], texts: [], canAsk: false });
  vi.stubEnv("RESEND_KEY", "secret");
  expect(await mailOf(null)).toEqual({ receipts: [], texts: [], canAsk: true });
});

async function withSweeps() {
  const context = await withMail();
  const { t, wait } = context;
  const sweep = async () => {
    await t.mutation(internal.jobs.retention.start, {});
    await wait(1);
  };
  return { ...context, sweep };
}

test("an address goes 30 days after the list was closed", async () => {
  const { take, leave, wait, closeList, contacts, sweep, mine } = await withSweeps();
  const gift = await take();
  await leave(gift);
  await closeList();
  await wait(29 * DAY);
  await sweep();
  expect(await mine(gift.session)).toMatchObject([{ readOnly: true, mail: { contact: {} } }]);
  await wait(2 * DAY);
  await sweep();
  expect(await contacts()).toEqual([]);
});

test("an address goes after a year without use, and what says that we wrote after a week", async () => {
  const { take, leave, wait, contacts, outbox, sweep } = await withSweeps();
  await leave(await take());
  await wait(6 * DAY);
  await sweep();
  expect(await outbox()).toHaveLength(1);
  await wait(2 * DAY);
  await sweep();
  expect(await outbox()).toEqual([]);
  await wait(356 * DAY);
  await sweep();
  expect(await contacts()).toHaveLength(1);
  await wait(2 * DAY);
  await sweep();
  expect(await contacts()).toEqual([]);
});
