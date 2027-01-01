import { readFileSync } from "node:fs";
import { ConvexHttpClient } from "convex/browser";
import type { FunctionArgs, FunctionReference, FunctionReturnType } from "convex/server";
import { api, internal } from "../convex/_generated/api.js";
import { signOwnerToken } from "../scripts/ownerToken.ts";
import { TEST_ISSUER } from "../shared/authProviders.ts";
import type { CommitmentAction } from "../shared/commitments.ts";
import { servicePaths, type ListView, type Receipt } from "../shared/contracts.ts";
import { randomSecret, sha256 } from "../shared/crypto.ts";
import { SERVICE_TOKEN_HEADER, signServiceToken } from "../shared/serviceToken.ts";
import { issueLinks, leo, type Link } from "./fixtures/leo.ts";

/** Talks to the real Convex backend that scripts/local.mjs started on this machine. */

const keys = JSON.parse(readFileSync(".local/keys.json", "utf8"));
const settings = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .flatMap((line) => (/^\w+=/.test(line) ? [line.trim().split(/=(.*)/s).slice(0, 2)] : [])),
) as Record<string, string>;
export const siteUrl = settings.VITE_CONVEX_SITE_URL!;
const { adminKey } = JSON.parse(readFileSync(".convex/local/default/config.json", "utf8"));

const admin = new ConvexHttpClient(settings.VITE_CONVEX_URL!);
// Internal functions are only callable with the deployment's own key. The method exists for tools
// like this one but is left out of the published types.
(admin as unknown as { setAdminAuth(key: string): void }).setAdminAuth(adminKey);

type Internal<Kind extends "query" | "mutation"> = FunctionReference<Kind, "internal">;

export const runMutation = <F extends Internal<"mutation">>(fn: F, args: FunctionArgs<F>) =>
  admin.mutation(fn as never, args as never) as Promise<FunctionReturnType<F>>;
export const runQuery = <F extends Internal<"query">>(fn: F, args: FunctionArgs<F>) =>
  admin.query(fn as never, args as never) as Promise<FunctionReturnType<F>>;

export const ownerToken = (subject: string): Promise<string> =>
  signOwnerToken(keys.ownerPrivateJwk, subject);

/** A Convex client signed in as an owner through the test issuer. */
export async function ownerClient(subject: string): Promise<ConvexHttpClient> {
  const client = new ConvexHttpClient(settings.VITE_CONVEX_URL!);
  client.setAuth(await ownerToken(subject));
  return client;
}

/** Every email to an address that scripts/mailbox.mjs took instead of sending it, oldest first. */
export async function mailsTo(address: string) {
  const { mails } = (await (await fetch("http://127.0.0.1:4174")).json()) as {
    mails: { to: string[]; subject: string; text: string; html: string }[];
  };
  return mails.filter(({ to }) => to.includes(address));
}

/** Deletes everything of an owner. Their sign-in stays, because only a browser deletes that. */
export async function deleteAccount(subject: string): Promise<boolean> {
  const client = await ownerClient(subject);
  return client.action(api.owner.removal.remove, { token: await ownerToken(subject) });
}

/**
 * A new copy of Leo's list with its own links, so tests never affect each other. Unless it says
 * otherwise, nothing is missing in English. A page that waits for a translation asks for the list
 * once more, at a moment that no test can know.
 */
export async function seedLeo(
  overrides: {
    wishes?: FunctionArgs<typeof internal.testing.seedList>["wishes"];
    shares?: typeof leo.shares;
    isEnglish?: boolean;
  } = {},
) {
  const { shares, ...list } = { isEnglish: true, ...leo, ...overrides };
  const owner = `owner-${randomSecret().slice(0, 8)}`;
  const { links, rows } = await issueLinks(shares);
  const seeded = await runMutation(internal.testing.seedList, {
    ...list,
    ownerToken: `${TEST_ISSUER}|${owner}`,
    shares: rows,
  });
  return { ...seeded, wish: seeded.wishes[0]!, links, owner };
}

export type Reply<T = unknown> = { status: number; body: T };

/** Sends what the Worker would send. */
export async function callService<T = unknown>(path: string, payload: unknown): Promise<Reply<T>> {
  const body = JSON.stringify(payload);
  const token = await signServiceToken(keys.serviceKey, path, body);
  return post<T>(path, body, { [SERVICE_TOKEN_HEADER]: token });
}

export async function post<T = unknown>(
  path: string,
  body: string,
  headers: Record<string, string> = {},
): Promise<Reply<T>> {
  const url = siteUrl + path;
  const response = await fetch(url, { method: "POST", body, headers });
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    return { status: response.status, body: text as T };
  }
}

/** Opens a link in what amounts to a brand new browser. */
export async function openLink({ publicId, secret }: Link) {
  const sessionDigest = await sha256(randomSecret());
  const { status, body } = await callService<{ list: ListView }>(servicePaths.exchange, {
    publicId,
    secretDigest: await sha256(secret),
    sessionDigest: null,
    freshSessionDigest: sessionDigest,
    ownerDigest: null,
  });
  if (status !== 200) throw new Error(`Exchange failed with ${status}: ${JSON.stringify(body)}`);
  const session = { publicId, sessionDigest };
  const reader = { ...session, ownerDigest: null };
  return {
    sessionDigest,
    list: body.list,
    read: () => callService<ListView>(servicePaths.list, reader),
    reserve: (wishId: string, optionId: string, view: string, requestKey = randomSecret()) =>
      callService<{ receipt?: Receipt; error?: { code: string } }>(servicePaths.reserve, {
        ...session,
        wishId,
        optionId,
        view,
        requestKey,
      }),
    pledge: (wishId: string, amountMinor: number, view: string, requestKey = randomSecret()) =>
      callService<{ receipt?: Receipt; error?: { code: string } }>(servicePaths.pledge, {
        ...session,
        wishId,
        amountMinor,
        view,
        requestKey,
      }),
    /** Makes a private link to the gift, and returns its secret. */
    issue: async ({ id: receiptId }: Receipt) => {
      const secret = randomSecret();
      const secretDigest = await sha256(secret);
      const input = { sessionDigest, receiptId, secretDigest };
      const { status } = await callService(servicePaths.issue, input);
      if (status !== 200) throw new Error(`No private link: ${status}`);
      return secret;
    },
    adjust: ({ id, revision }: Receipt, amountMinor: number, requestKey = randomSecret()) =>
      callService<{ receipt?: Receipt; error?: { code: string } }>(servicePaths.adjust, {
        sessionDigest,
        receiptId: id,
        amountMinor,
        revision,
        requestKey,
      }),
    change: ({ id, revision }: Receipt, action: CommitmentAction, requestKey = randomSecret()) =>
      callService<{ receipt?: Receipt; error?: { code: string } }>(servicePaths.change, {
        sessionDigest,
        receiptId: id,
        action,
        revision,
        requestKey,
      }),
  };
}

/** Uses a private link to a gift, in what amounts to a brand new browser. */
export async function recover(secret: string) {
  return callService(servicePaths.recover, {
    secretDigest: await sha256(secret),
    requestKey: randomSecret(),
    sessionDigest: null,
    freshSessionDigest: await sha256(randomSecret()),
  });
}

export type Guest = Awaited<ReturnType<typeof openLink>>;

export function guestWishes(list: ListView) {
  if (list.role !== "guest") throw new Error("Expected a guest view");
  return list.wishes;
}
