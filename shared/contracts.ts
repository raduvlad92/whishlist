import { z } from "zod";
import { COMMITMENT_ACTIONS, type CommitmentState, GUEST_NAME_LENGTH } from "./commitments.ts";
import type { PublicKind, Term } from "./kinds.ts";
import type { Language } from "./languages.ts";
import type { Price } from "./money.ts";
import type { Picture } from "./pictures.ts";
import { REPORT_REASONS } from "./reports.ts";
import type { Theme } from "./themes.ts";

/** Request shapes are checked by the Worker and again by Convex. */

export const digest = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const publicId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
/** Every value that we ever give out to be sent back. */
const opaque = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
/** Chosen once per attempt and reused for every retry of it. */
const requestKey = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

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

/** In minor units, such as cents. */
const amountMinor = z.int().positive();

export const pledgeRequest = z.strictObject({
  publicId,
  wishId: opaque,
  amountMinor,
  /** Which version of the wish the guest was looking at, and so also in which currency. */
  view: opaque,
  requestKey,
});
export type PledgeRequest = z.infer<typeof pledgeRequest>;

/** Pledges another amount instead. Taking a pledge back is an ordinary release. */
export const adjustRequest = z.strictObject({
  amountMinor,
  revision: z.int().positive(),
  requestKey,
});
export type AdjustRequest = z.infer<typeof adjustRequest>;

export const changeRequest = z.strictObject({
  action: z.enum(COMMITMENT_ACTIONS),
  /** Which version of the receipt the guest was looking at. */
  revision: z.int().positive(),
  requestKey,
});
export type ChangeRequest = z.infer<typeof changeRequest>;

/**
 * Tells the organiser who a gift is from. Null takes the name back. Doing it twice changes nothing
 * more, so unlike other changes it needs no request key.
 */
export const nameRequest = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(GUEST_NAME_LENGTH)
    // Neither control characters nor halves of characters, which no database can store.
    .regex(/^[^\p{Cc}\p{Cs}]+$/u)
    .nullable(),
});
export type NameRequest = z.infer<typeof nameRequest>;

/** Tells us that something is wrong with a link. */
export const reportRequest = z.strictObject({
  publicId,
  reason: z.enum(REPORT_REASONS),
  /** The idea it is about. */
  wishId: opaque.nullable(),
});
export type ReportRequest = z.infer<typeof reportRequest>;

/** Lets this browser manage the gift that a private link is for. */
export const recoverRequest = z.strictObject({ secret: digest, requestKey });
export type RecoverRequest = z.infer<typeof recoverRequest>;

// Worker to Convex. Raw secrets stop at the Worker, so Convex only ever sees digests.

/** A browser that may not have a session yet. */
const visitor = { sessionDigest: digest.nullable(), freshSessionDigest: digest };

export const exchangeCall = z.strictObject({
  publicId,
  secretDigest: digest,
  ...visitor,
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
export const reportCall = reportRequest.extend({ sessionDigest: digest });
export const receiptsCall = z.strictObject({ sessionDigest: digest });
export const changeCall = changeRequest.extend({ receiptId: opaque, sessionDigest: digest });
export const pledgeCall = pledgeRequest.extend({ sessionDigest: digest });
export const adjustCall = adjustRequest.extend({ receiptId: opaque, sessionDigest: digest });
export const nameCall = nameRequest.extend({ receiptId: opaque, sessionDigest: digest });
export const issueCall = z.strictObject({
  receiptId: opaque,
  sessionDigest: digest,
  secretDigest: digest,
});
export const recoverCall = z.strictObject({ secretDigest: digest, requestKey, ...visitor });

export const guestPictureCall = z.strictObject({
  publicId,
  sessionDigest: digest,
  pictureId: opaque,
});

// The first and the last of these also carry the sign-in of the organiser who is asking.
export const beginPictureCall = z.strictObject({});
export const finishPictureCall = z.strictObject({
  pictureId: opaque,
  width: z.int().positive(),
  height: z.int().positive(),
  bytes: z.int().positive(),
});
export const ownPictureCall = z.strictObject({ pictureId: opaque });

/** Names the pictures whose files are gone, and asks which ones are next. */
export const sweepPicturesCall = z.strictObject({ gone: z.array(opaque).max(100) });

export const healthCall = z.strictObject({});
/** A guest got no answer. Says where, but not from whom or about what. */
export const failureCall = z.strictObject({
  requestId: opaque,
  route: z.string().max(100),
});

export const servicePaths = {
  exchange: "/service/guest/exchange",
  list: "/service/guest/list",
  version: "/service/guest/version",
  reveal: "/service/guest/reveal",
  reserve: "/service/guest/reserve",
  receipts: "/service/guest/receipts",
  change: "/service/guest/change",
  pledge: "/service/guest/pledge",
  adjust: "/service/guest/adjust",
  name: "/service/guest/name",
  issue: "/service/guest/issue",
  recover: "/service/guest/recover",
  report: "/service/guest/report",
  guestPicture: "/service/guest/picture",
  beginPicture: "/service/owner/picture/begin",
  finishPicture: "/service/owner/picture/finish",
  ownPicture: "/service/owner/picture",
  sweepPictures: "/service/pictures/sweep",
  health: "/service/health",
  failure: "/service/failure",
} as const;

// Responses. Guest and recipient views are separate types on purpose: a recipient view has no
// field that could carry a gift's status.

/** A shop that sells an option. Without a price, the option's own price applies. */
export type OfferView = { id: string; url: string; price: Price | null };

export type OptionView = { id: string; label: string; price: Price | null; offers: OfferView[] };

/** How far a contribution has come, everyone together. Never says who, or how many they are. */
export type Progress = { target: Price; missing: Price };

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
  /**
   * What this guest pledged. Null for a gift. The progress is about everyone, so it is null once
   * the guest can't open the list any more.
   */
  pledge: { amount: Price; progress: Progress | null } | null;
  /** What this guest wants to be called. Only they see it, and the organiser after a warning. */
  guestName: string | null;
  state: CommitmentState;
  revision: number;
  /** The organiser closed the list, so this can no longer be changed. */
  readOnly: boolean;
  /** The organiser took the idea back after the guest chose it. */
  withdrawn: boolean;
};

/** Goes into the address of a private link, after the #. */
export type PrivateLink = { secret: string; expiresAt: number };

type WishView = {
  id: string;
  kind: PublicKind;
  title: string;
  note: string | null;
  mostWanted: boolean;
  terms: Term[];
  picture: Picture | null;
  options: OptionView[];
};

/** "mine" may also be something that the organiser cancelled. The state of the receipt says so. */
export type GuestWish = WishView & {
  view: string;
  /** Only for contributions. */
  progress: Progress | null;
} & ({ status: "available" | "covered" } | { status: "mine"; receipt: Receipt });

export type GuestView = {
  role: "guest";
  marker: string;
  title: string;
  theme: Theme;
  cover: Picture | null;
  greeting: string | null;
  language: Language | null;
  wishes: GuestWish[];
  /** This guest's own gifts from the same list that are not with any of these wishes. */
  unlistedGifts: Receipt[];
};

export type RecipientWish = WishView;

export type RecipientView = {
  role: "recipient";
  marker: string;
  title: string;
  theme: Theme;
  cover: Picture | null;
  greeting: string | null;
  language: Language | null;
  wishes: RecipientWish[];
};

export type ListView = GuestView | RecipientView;

export type ConflictCode =
  /** Another guest holds this wish. Never say who, or which option. */
  | "already_reserved"
  /** A pledge for more than is still missing. */
  | "too_much"
  /** As many people have pledged as can. */
  | "full"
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

/** Why a picture can't be uploaded. */
export type PictureCode =
  /** Nobody is signed in, or not any more. */
  | "signed_out"
  /** Not a JPEG, PNG or WebP, or damaged. */
  | "not_a_picture"
  | "too_big"
  /** This account has uploaded as many as it can in one day. */
  | "too_many_pictures"
  /** Uploads are switched off for a while, see shared/pauses.ts. */
  | "pictures_paused";

export type ErrorCode =
  | ConflictCode
  | PictureCode
  | "invalid"
  | "forbidden"
  | "unavailable"
  /** Too many requests. This one was not carried out. */
  | "too_many"
  /** Everything is switched off for a while, see shared/pauses.ts. */
  | "paused"
  | "temporary";
export type ErrorBody = { error: { code: ErrorCode; requestId: string } };
