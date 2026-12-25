import { z } from "zod";
import { COMMITMENT_ACTIONS, type CommitmentState } from "./commitments.ts";
import type { PublicKind, Term } from "./kinds.ts";
import type { Language } from "./languages.ts";
import type { Price } from "./money.ts";
import type { Theme } from "./themes.ts";

/** Request shapes are checked by the Worker and again by Convex. */

export const digest = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const publicId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
const opaque = z.string().min(1).max(64);
/** Chosen once per attempt and reused for every retry of it. */
const requestKey = z.string().min(16).max(64);

// Browser to Worker

export const exchangeRequest = z.strictObject({ publicId, secret: digest });

export const reserveRequest = z.strictObject({
  publicId,
  wishId: opaque,
  optionId: opaque,
  /** Which version of the wish the guest was looking at. */
  view: opaque,
  requestKey,
});
export type ReserveRequest = z.infer<typeof reserveRequest>;

export const changeRequest = z.strictObject({
  action: z.enum(COMMITMENT_ACTIONS),
  /** Which version of the receipt the guest was looking at. */
  revision: z.int().positive(),
  requestKey,
});
export type ChangeRequest = z.infer<typeof changeRequest>;

// Worker to Convex. Raw secrets stop at the Worker, so Convex only ever sees digests.

export const exchangeCall = z.strictObject({
  publicId,
  secretDigest: digest,
  sessionDigest: digest.nullable(),
  freshSessionDigest: digest,
  ownerDigest: digest.nullable(),
});
export const listCall = z.strictObject({
  publicId,
  sessionDigest: digest,
  /** Set if an organiser is signed in to this browser. */
  ownerDigest: digest.nullable(),
});
export const revealCall = z.strictObject({ publicId, ownerDigest: digest });
export const reserveCall = reserveRequest.extend({ sessionDigest: digest });
export const receiptsCall = z.strictObject({ sessionDigest: digest });
export const changeCall = changeRequest.extend({ receiptId: opaque, sessionDigest: digest });

export const servicePaths = {
  exchange: "/service/guest/exchange",
  list: "/service/guest/list",
  version: "/service/guest/version",
  reveal: "/service/guest/reveal",
  reserve: "/service/guest/reserve",
  receipts: "/service/guest/receipts",
  change: "/service/guest/change",
} as const;

// Responses. Guest and recipient views are separate types on purpose: a recipient view has no
// field that could carry a gift's status.

/** A shop that sells an option. Without a price, the option's own price applies. */
export type OfferView = { id: string; url: string; price: Price | null };

export type OptionView = { id: string; label: string; price: Price | null; offers: OfferView[] };

export type Receipt = {
  id: string;
  optionId: string;
  wishTitle: string;
  optionLabel: string;
  price: Price | null;
  kind: PublicKind;
  /** What the guest agreed to. The organiser may have changed the idea since. */
  terms: Term[];
  /** Where to buy it, as far as the guest's link said so. Ends with that link. */
  offers: OfferView[];
  /** The list it came from. Null once the guest can't open that any more. */
  listTitle: string | null;
  state: CommitmentState;
  revision: number;
  /** The organiser closed the list, so this can no longer be changed. */
  readOnly: boolean;
  /** The organiser took the idea back after the guest chose it. */
  withdrawn: boolean;
};

type WishView = {
  id: string;
  kind: PublicKind;
  title: string;
  note: string | null;
  mostWanted: boolean;
  terms: Term[];
  options: OptionView[];
};

export type GuestWish = WishView & { view: string } & ({ status: "available" | "covered" } | { status: "mine"; receipt: Receipt });

export type GuestView = {
  role: "guest";
  marker: string;
  title: string;
  theme: Theme;
  greeting: string | null;
  language: Language | null;
  wishes: GuestWish[];
  /** This guest's own gifts from the same list that the link no longer shows. */
  unlistedGifts: Receipt[];
};

export type RecipientWish = WishView;

export type RecipientView = {
  role: "recipient";
  marker: string;
  title: string;
  theme: Theme;
  greeting: string | null;
  language: Language | null;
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
  /** The receipt was changed somewhere else, such as in another tab. */
  | "receipt_changed"
  /** The list's own organiser is asking, and has not agreed to see what is covered. */
  | "own_list"
  /** The list is closed. */
  | "read_only"
  /** The request key was already used for something else. */
  | "request_key_reused";

export type ErrorCode =
  | ConflictCode
  | "invalid"
  | "forbidden"
  | "unavailable"
  /** Too many requests. This one was not carried out. */
  | "too_many"
  | "temporary";
export type ErrorBody = { error: { code: ErrorCode; requestId: string } };
