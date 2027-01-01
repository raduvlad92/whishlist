import { z } from "zod";
import {
  COMMITMENT_ACTIONS,
  type CommitmentState,
  type Copies,
  GUEST_NAME_LENGTH,
} from "./commitments.ts";
import type { PublicKind, Term } from "./kinds.ts";
import { LANGUAGES, type Language } from "./languages.ts";
import { REFERENCE } from "./mail.ts";
import type { Price } from "./money.ts";
import type { Picture } from "./pictures.ts";
import { REPORT_REASONS } from "./reports.ts";
import type { Theme } from "./themes.ts";
import type { Translated, Translation } from "./translations.ts";

/** Request shapes are checked by the Worker and again by Convex. */

export const digest = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const publicId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);
/** Every value that we ever give out to be sent back. */
const opaque = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
/** Chosen once per attempt and reused for every retry of it. */
const requestKey = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

// Browser to Worker

const language = z.enum(LANGUAGES);

export const exchangeRequest = z.strictObject({
  publicId,
  secret: digest,
  /** Only if they chose one themselves. It comes from their browser, where anything could be. */
  language: language.optional().catch(undefined),
});

/** Asks for the ideas on a link that are not in this language so far. */
export const translationRequest = z.strictObject({ language });
/** The same for an organiser. Without a list, it is about their private ideas. */
export const ownTranslationRequest = translationRequest.extend({ listId: opaque.nullable() });
export type OwnTranslationRequest = z.infer<typeof ownTranslationRequest>;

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

/** Written the same way every time, because we compare them. */
const address = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** What a guest wants to do about emails for one of their gifts. */
export const mailRequest = z.discriminatedUnion("action", [
  /** Leaves an address, and sends a private link there. */
  z.strictObject({
    action: z.literal("leave"),
    address,
    /** Whether to send the one reminder as well. */
    remind: z.boolean(),
    language,
    requestKey,
  }),
  /** Sends another link to the address that we know. */
  z.strictObject({ action: z.literal("send"), language, requestKey }),
  z.strictObject({ action: z.literal("remind"), on: z.boolean() }),
  /** Deletes the address. */
  z.strictObject({ action: z.literal("forget") }),
]);
export type MailRequest = z.infer<typeof mailRequest>;

/**
 * From somebody who can't get at their gift any more. The answer never says whether we know the
 * address or the reference, which would tell a stranger as well.
 */
export const askRequest = z.strictObject({
  address,
  reference: z.string().regex(REFERENCE),
  action: z.enum(["send", "forget"]),
});
export type AskRequest = z.infer<typeof askRequest>;

// Worker to Convex. Raw secrets stop at the Worker, so Convex only ever sees digests.

/** A browser that may not have a session yet. */
const visitor = { sessionDigest: digest.nullable(), freshSessionDigest: digest };

/** Missing in what the Worker asked before there were translations. */
const reader = {
  language: language.nullable().default(null),
  /** What the browser prefers, if it is one of ours. */
  preferred: language.nullable().default(null),
};

export const exchangeCall = z.strictObject({
  publicId,
  secretDigest: digest,
  ...visitor,
  ownerDigest: digest.nullable(),
  ...reader,
});

const visit = {
  publicId,
  sessionDigest: digest,
  /** Set if an organiser is signed in to this browser. */
  ownerDigest: digest.nullable(),
};
export const listCall = z.strictObject({ ...visit, ...reader });
export const versionCall = z.strictObject(visit);
export const takeTextsCall = translationRequest.extend(visit);
export const takeOwnTextsCall = ownTranslationRequest;
/** Brings back what was translated, with the ticket that came with the texts. */
export const finishTextsCall = z.strictObject({
  ideas: z.array(
    z.strictObject({
      id: opaque,
      ticket: opaque,
      texts: z.array(z.strictObject({ from: z.string(), to: z.string() })),
      isComplete: z.boolean(),
    }),
  ),
});
export type FinishedTexts = z.infer<typeof finishTextsCall>;
export const revealCall = z.strictObject({ publicId, ownerDigest: digest });
export const reserveCall = reserveRequest.extend({ sessionDigest: digest });
export const reportCall = reportRequest.extend({ sessionDigest: digest });
/** Without a session there are no receipts, but the answer says more than that. */
export const receiptsCall = z.strictObject({
  sessionDigest: digest.nullable(),
  language: language.default("en"),
});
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
export const mailCall = z.strictObject({
  receiptId: opaque,
  sessionDigest: digest,
  request: mailRequest,
});
export const askCall = askRequest;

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

/** A picture from a shop's page. Convex asks the Worker for it, which then asks where it is. */
export const takePictureCall = z.strictObject({ pictureId: opaque });

/** Names the pictures whose files are gone, and asks which ones are next. */
export const sweepPicturesCall = z.strictObject({ gone: z.array(opaque).max(100) });

/** Asks for one part of a backup. The first one is at null. */
export const backupCall = z.strictObject({
  at: z.strictObject({ table: z.string(), cursor: z.string().nullable() }).nullable(),
});
export const finishBackupCall = z.strictObject({});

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
  takeTexts: "/service/guest/texts",
  takeOwnTexts: "/service/owner/texts",
  finishTexts: "/service/texts/finish",
  reveal: "/service/guest/reveal",
  reserve: "/service/guest/reserve",
  receipts: "/service/guest/receipts",
  change: "/service/guest/change",
  pledge: "/service/guest/pledge",
  adjust: "/service/guest/adjust",
  name: "/service/guest/name",
  issue: "/service/guest/issue",
  recover: "/service/guest/recover",
  mail: "/service/guest/mail",
  ask: "/service/guest/ask",
  report: "/service/guest/report",
  guestPicture: "/service/guest/picture",
  beginPicture: "/service/owner/picture/begin",
  finishPicture: "/service/owner/picture/finish",
  ownPicture: "/service/owner/picture",
  takePicture: "/service/pictures/take",
  sweepPictures: "/service/pictures/sweep",
  backup: "/service/backup",
  finishBackup: "/service/backup/finish",
  health: "/service/health",
  failure: "/service/failure",
} as const;

// Responses. Guest and recipient views are separate types on purpose: a recipient view has no
// field that could carry a gift's status.

/** A shop that sells an option. Without a price, the option's own price applies. */
export type OfferView = {
  id: string;
  url: string;
  price: Price | null;
  /** When the shop's page showed that price. Missing if the organiser entered it. */
  seenAt?: number | undefined;
};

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
  mail: ReceiptMail;
};

/** What there is to say about emails for one gift. */
export type ReceiptMail = {
  /** False while nobody can be sent anything. Then all that a guest can do is delete an address. */
  isOn: boolean;
  /** There is one reminder for each gift, and only while there is still something to do. */
  canRemind: boolean;
  contact: {
    /** Such as "m…@example.com". Whoever was given a private link sees this too. */
    address: string;
    reference: string;
    /** When the reminder is sent, or was. */
    remindAt: number | null;
  } | null;
};

/** The gifts of a browser. */
export type MyGifts = {
  receipts: Receipt[];
  /** What of them is different in the language of this guest. */
  texts: Translated[];
  /** Whether those who miss one can ask for a link by email. */
  canAsk: boolean;
};

/** What became of an email that a guest asked for. We go on trying until it is one of the others. */
export type MailState = "waiting" | "sent" | "failed";
export type MailReply = { receipt: Receipt; state: MailState | null };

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
  /** How many more people can get one. Null for the usual idea, which is for one person. */
  left: Copies | null;
} & ({ status: "available" | "covered" } | { status: "mine"; receipt: Receipt });

export type GuestView = {
  role: "guest";
  marker: string;
  title: string;
  theme: Theme;
  cover: Picture | null;
  greeting: string | null;
  language: Language | null;
  translation: Translation;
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
  translation: Translation;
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

/** Why there is no email. Never said to somebody who asks for one without having the gift. */
export type MailCode =
  /** Nobody can be sent anything at the moment. */
  | "mail_paused"
  /** As many as we send in one day, to this address or altogether. */
  | "too_many_mails";

export type ErrorCode =
  | ConflictCode
  | PictureCode
  | MailCode
  | "invalid"
  | "forbidden"
  | "unavailable"
  /** Too many requests. This one was not carried out. */
  | "too_many"
  /** Everything is switched off for a while, see shared/pauses.ts. */
  | "paused"
  | "temporary";
export type ErrorBody = { error: { code: ErrorCode; requestId: string } };
