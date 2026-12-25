import { z } from "zod";
import type { Price } from "./money.ts";

/** Request shapes are checked by the Worker and again by Convex. */

const digest = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const publicId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const opaque = z.string().min(1).max(64);

// Browser to Worker

export const exchangeRequest = z.strictObject({ publicId, secret: digest });

export const reserveRequest = z.strictObject({
  publicId,
  wishId: opaque,
  optionId: opaque,
  /** Which version of the wish the guest was looking at. */
  view: opaque,
  /** Chosen once per attempt and reused for every retry of it. */
  requestKey: z.string().min(16).max(64),
});
export type ReserveRequest = z.infer<typeof reserveRequest>;

// Worker to Convex. Raw secrets stop at the Worker, so Convex only ever sees digests.

export const exchangeCall = z.strictObject({
  publicId,
  secretDigest: digest,
  sessionDigest: digest.nullable(),
  freshSessionDigest: digest,
});
export const listCall = z.strictObject({ publicId, sessionDigest: digest });
export const reserveCall = reserveRequest.extend({ sessionDigest: digest });

export const servicePaths = {
  exchange: "/service/guest/exchange",
  list: "/service/guest/list",
  version: "/service/guest/version",
  reserve: "/service/guest/reserve",
} as const;

// Responses. Guest and recipient views are separate types on purpose: a recipient view has no
// field that could carry a gift's status.

export type OptionView = { id: string; label: string; price: Price | null };

export type Receipt = {
  id: string;
  wishTitle: string;
  optionLabel: string;
  price: Price | null;
};

export type GuestWish = {
  id: string;
  view: string;
  title: string;
  note: string | null;
  options: OptionView[];
} & ({ status: "available" | "covered" } | { status: "mine"; receipt: Receipt });

export type GuestView = {
  role: "guest";
  marker: string;
  title: string;
  greeting: string | null;
  wishes: GuestWish[];
};

export type RecipientWish = { id: string; title: string; note: string | null; options: OptionView[] };

export type RecipientView = {
  role: "recipient";
  marker: string;
  title: string;
  greeting: string | null;
  wishes: RecipientWish[];
};

export type ListView = GuestView | RecipientView;

export type ConflictCode =
  /** Another guest holds this wish. Never say who, or which option. */
  | "already_reserved"
  /** This browser already holds the wish through an earlier attempt. */
  | "already_yours"
  /** The owner changed the wish after the guest loaded it. */
  | "changed"
  /** The request key was already used for something else. */
  | "request_key_reused";

export type ErrorCode = ConflictCode | "invalid" | "forbidden" | "unavailable" | "temporary";
export type ErrorBody = { error: { code: ErrorCode; requestId: string } };
