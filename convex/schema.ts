import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import {
  auditAction,
  comebackSums,
  copies,
  currency,
  fault,
  happening,
  kind,
  language,
  offer,
  outcomeSums,
  picture,
  price,
  publicKind,
  reportReason,
  terms,
  theme,
} from "./lib/validators.ts";

export default defineSchema({
  accounts: defineTable({
    tokenIdentifier: v.string(),
  }).index("by_token", ["tokenIdentifier"]),

  /**
   * Accounts that were deleted. It says what is still left to do, and keeps a restored backup from
   * bringing them back.
   */
  deletionLedger: defineTable({
    tokenIdentifier: v.string(),
    accountId: v.id("accounts"),
    requestedAt: v.number(),
    /** When the last of its data was gone. */
    erasedAt: v.union(v.number(), v.null()),
    /** Lets the browser say that the sign-in at Clerk is gone as well. Null once it is. */
    receipt: v.union(v.string(), v.null()),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_account", ["accountId"])
    .index("by_erased", ["erasedAt"])
    .index("by_receipt", ["receipt"]),

  /** People that lists or private ideas are for. A profile goes once nothing is for them any more. */
  profiles: defineTable({
    accountId: v.id("accounts"),
    displayName: v.string(),
  }).index("by_account", ["accountId"]),

  lists: defineTable({
    accountId: v.id("accounts"),
    profileId: v.id("profiles"),
    title: v.string(),
    /** Suggested for new prices. Existing prices keep the currency they were entered in. */
    currency,
    /** Such as "2027-03-14". */
    occasionDate: v.union(v.string(), v.null()),
    /** Missing on lists from before there were themes. They look like DEFAULT_THEME. */
    theme: v.optional(theme),
    /** On the tag at the top of the page. Whoever can open the list sees it. */
    cover: v.optional(picture),
    state: v.union(
      v.literal("draft"),
      v.literal("active"),
      v.literal("closed"),
      v.literal("archived"),
    ),
    /** When it was closed, also if it is archived by now. Guests keep their receipts for a while. */
    closedAt: v.union(v.number(), v.null()),
    /** Nothing says any more who chose what on it. Missing until then, see convex/jobs/retention.ts. */
    guestsForgotten: v.optional(v.literal(true)),
    revision: v.number(),
    /** Chosen by the browser that started the list, so saving it twice still makes one list. */
    draftKey: v.string(),
  })
    .index("by_account_and_state", ["accountId", "state"])
    .index("by_account_and_draft_key", ["accountId", "draftKey"])
    .index("by_guests_forgotten_and_closed", ["guestsForgotten", "closedAt"])
    .index("by_profile", ["profileId"])
    .index("by_cover", ["cover.id"]),

  /** See `privateIdeaInput`. Nothing that serves guests may read these. */
  privateIdeas: defineTable({
    accountId: v.id("accounts"),
    profileId: v.id("profiles"),
    title: v.string(),
    details: v.string(),
    price: v.union(price, v.null()),
    url: v.string(),
    picture: v.optional(picture),
    note: v.union(v.string(), v.null()),
    /** Such as "2027-03-14". */
    date: v.union(v.string(), v.null()),
    tags: v.array(v.string()),
    status: v.union(v.literal("open"), v.literal("bought"), v.literal("dismissed")),
    /** When it was bought or dismissed. */
    settledAt: v.union(v.number(), v.null()),
    revision: v.number(),
  })
    .index("by_account", ["accountId"])
    .index("by_profile", ["profileId"])
    .index("by_picture", ["picture.id"]),

  // Nothing a reservation does may write to `lists`, `wishes` or `options`. Owners subscribe to
  // these, so even an unrelated-looking change would tell them that something happened.
  wishes: defineTable({
    listId: v.id("lists"),
    kind,
    title: v.string(),
    note: v.union(v.string(), v.null()),
    mostWanted: v.boolean(),
    /** Everyone who sees the idea sees these too. */
    terms,
    /** Only for the organiser. No link may ever show them. */
    tags: v.array(v.string()),
    /** How many people can get it, each one of their own. Missing on ideas from before: only one. */
    copies: v.optional(copies),
    /**
     * It has been on a link, so guests may have acted on it, not even while no link shows it.
     * Missing on ideas from before we kept this.
     */
    wasShared: v.optional(v.boolean()),
    picture: v.optional(picture),
    state: v.union(v.literal("listed"), v.literal("withdrawn")),
    order: v.number(),
    revision: v.number(),
  })
    .index("by_list_and_order", ["listId", "order"])
    .index("by_list_and_state_and_order", ["listId", "state", "order"])
    .index("by_picture_and_list", ["picture.id", "listId"]),

  options: defineTable({
    wishId: v.id("wishes"),
    /** What sets it apart. Empty if the wish has only this one option and no more to say. */
    label: v.string(),
    price: v.union(price, v.null()),
    /** At most five, so they are kept here instead of being looked up for every option shown. */
    offers: v.array(offer),
    order: v.number(),
  }).index("by_wish_and_order", ["wishId", "order"]),

  /**
   * Pictures that organisers uploaded, or that came from a shop's page. Their files are in a
   * private bucket which only the Worker can reach. A row is there before its files, and goes after
   * them. See convex/jobs/pictures.ts. Several ideas can show the same one, if one of them was
   * copied from the other.
   */
  pictures: defineTable({
    accountId: v.id("accounts"),
    /** What its files are called. Never leaves our servers. */
    key: v.string(),
    state: v.union(
      v.literal("uploading"),
      /** Uploaded, and nothing shows it so far. */
      v.literal("ready"),
      v.literal("used"),
      v.literal("removed"),
    ),
    /** Width and height of the large copy, and how much room the copies take. Null at first. */
    size: v.union(v.object({ width: v.number(), height: v.number(), bytes: v.number() }), v.null()),
    /** Where the Worker can get it, until it has asked. Only for one from a shop's page. */
    from: v.optional(v.array(v.string())),
    changedAt: v.number(),
  })
    .index("by_account", ["accountId"])
    .index("by_state_and_changed", ["state", "changedAt"]),

  /** Links pasted together, until the organiser has decided about each of them. */
  batches: defineTable({
    listId: v.id("lists"),
    /** Chosen by the form that sent the text, so submitting it twice still makes one batch. */
    draftKey: v.string(),
    /** Pasted text that did not fit, one entry per line. */
    rest: v.string(),
    /** Nothing in it is undecided, and nothing is left over. Or its list was closed. */
    done: v.boolean(),
    /** When the organiser last decided about something in it. Missing on the oldest ones. */
    touchedAt: v.optional(v.number()),
  })
    .index("by_list_and_draft_key", ["listId", "draftKey"])
    .index("by_list_and_done", ["listId", "done"])
    .index("by_done_and_touched", ["done", "touchedAt"]),

  /** See shared/pasteReview.ts for what the fields say about a row together. */
  batchRows: defineTable({
    batchId: v.id("batches"),
    position: v.number(),
    /** Exactly what was pasted. */
    text: v.string(),
    title: v.string(),
    url: v.string(),
    price: v.union(price, v.null()),
    /** What it is. Guests will see it with the idea. */
    note: v.optional(v.union(v.string(), v.null())),
    /** From the shop's page. Goes to the idea once there is one. */
    picture: v.optional(picture),
    accepted: v.boolean(),
    skipped: v.boolean(),
    wishId: v.union(v.id("wishes"), v.null()),
    /** What it is waiting for. */
    lookupId: v.optional(v.id("lookups")),
    /** When the shop's page showed this price. Missing if the organiser entered it. */
    seenAt: v.optional(v.number()),
    /** What the organiser has to fill in or check, although we looked at the shop's page. */
    shopProblem: v.optional(
      v.union(
        v.literal("unreadable"),
        /** If there is a price, it is the lowest of them. */
        v.literal("several_prices"),
        v.literal("no_price"),
        /** The organiser has had as many pages looked at as anyone can in a day. */
        v.literal("limit"),
      ),
    ),
  })
    .index("by_batch_and_position", ["batchId", "position"])
    .index("by_picture", ["picture.id"]),

  /**
   * One page of a shop, for all rows of a batch that link to it, or for the form of one idea. See
   * convex/jobs/lookups.ts.
   */
  lookups: defineTable({
    /** Missing if it was for a form, which waits for the answer itself. */
    batchId: v.optional(v.id("batches")),
    accountId: v.id("accounts"),
    /** The organiser had it open in their browser and sent what it said, so nobody asked the shop. */
    wasOpen: v.optional(v.literal(true)),
    /** Its host, without "www.". */
    shop: v.string(),
    address: v.string(),
    state: v.union(
      v.literal("waiting"),
      v.literal("running"),
      v.literal("read"),
      v.literal("failed"),
      /** Nobody needed it any more. */
      v.literal("dropped"),
    ),
    attempts: v.number(),
    /** When to start it while it waits, and when to give up on the attempt while it runs. */
    dueAt: v.number(),
    /** Why the last attempt failed. */
    problem: v.union(v.string(), v.null()),
    /** What the page showed, and where its pictures are. */
    found: v.optional(
      v.object({
        price: v.union(price, v.null()),
        at: v.number(),
        pictures: v.array(v.string()),
      }),
    ),
  })
    .index("by_state_and_due", ["state", "dueAt"])
    .index("by_shop_and_state", ["shop", "state"])
    .index("by_batch", ["batchId"])
    .index("by_account", ["accountId"])
    .index("by_account_and_address", ["accountId", "address"]),

  shares: defineTable({
    listId: v.id("lists"),
    role: v.union(v.literal("guest"), v.literal("recipient")),
    state: v.union(v.literal("active"), v.literal("revoked")),
    /** Goes up when the link is rotated, which invalidates every grant issued before. */
    version: v.number(),
    publicId: v.string(),
    secretDigest: v.string(),
    /** Owner's private name for the link. Never sent to anyone who opens it. */
    label: v.string(),
    greeting: v.union(v.string(), v.null()),
    expiresAt: v.union(v.number(), v.null()),
    /** The highest price it shows. Missing on links from before there were caps. */
    cap: v.optional(v.union(price, v.null())),
    /** Null for whatever the browser prefers. Missing on links from before there were languages. */
    language: v.optional(v.union(language, v.null())),
    /** Chosen by the form that created the link, so submitting it twice still makes one link. */
    draftKey: v.string(),
    /**
     * Shows whatever is new on the list by itself, and changes without asking. Missing if the
     * organiser decides about each of them. Nothing that they left out ever comes back this way.
     */
    follows: v.optional(v.boolean()),
    /** An operator stopped it after a report. Its organiser can't undo that. */
    suspended: v.optional(v.literal(true)),
  })
    .index("by_public_id", ["publicId"])
    .index("by_suspended", ["suspended"])
    .index("by_list_and_state", ["listId", "state"])
    .index("by_list_and_draft_key", ["listId", "draftKey"]),

  /** Encrypted copies for the owner. Kept apart so that nothing guests can reach loads them. */
  shareSecrets: defineTable({
    shareId: v.id("shares"),
    copy: v.string(),
  }).index("by_share", ["shareId"]),

  shareSelections: defineTable({
    shareId: v.id("shares"),
    wishId: v.id("wishes"),
    /** Options that this link shows and that guests can reserve through it. */
    optionIds: v.array(v.id("options")),
    /** Shop links of those options that it shows. */
    offerIds: v.array(v.string()),
    /**
     * What the organiser approved as well, but what is no longer within the cap of this link. It
     * comes back when its price does. Whatever never was within the cap was never approved.
     */
    held: v.optional(
      v.object({ optionIds: v.array(v.id("options")), offerIds: v.array(v.string()) }),
    ),
    /** Random value that changes when what this link shows for this wish changes. */
    view: v.string(),
  })
    .index("by_share_and_wish", ["shareId", "wishId"])
    .index("by_wish", ["wishId"]),

  /**
   * One row for each change a link's visitors can see. Guests poll the newest value instead of
   * recomputing the list. Rows are only ever added: if every reservation updated one row, guests
   * choosing different gifts at the same moment would conflict with each other.
   */
  shareMarkers: defineTable({
    shareId: v.id("shares"),
    value: v.string(),
    /** Not `_creationTime`, which can put a change behind one that readers have already seen. */
    committedAt: v.commitTs(),
  }).index("by_share_and_commit", ["shareId", "committedAt"]),

  guestSessions: defineTable({
    digest: v.string(),
    expiresAt: v.number(),
  })
    .index("by_digest", ["digest"])
    .index("by_expiry", ["expiresAt"]),

  /** Browsers in which an organiser is signed in. Only used to warn them, never to let them in. */
  ownerSessions: defineTable({
    digest: v.string(),
    accountId: v.id("accounts"),
    expiresAt: v.number(),
  })
    .index("by_digest", ["digest"])
    .index("by_account", ["accountId"])
    .index("by_expiry", ["expiresAt"]),

  /** Lists whose organiser chose to see what is covered, until they sign out. */
  reveals: defineTable({
    ownerSessionId: v.id("ownerSessions"),
    listId: v.id("lists"),
  }).index("by_owner_session_and_list", ["ownerSessionId", "listId"]),

  shareGrants: defineTable({
    sessionId: v.id("guestSessions"),
    shareId: v.id("shares"),
    shareVersion: v.number(),
    expiresAt: v.number(),
  })
    .index("by_session_and_share", ["sessionId", "shareId"])
    .index("by_share", ["shareId"])
    .index("by_expiry", ["expiresAt"]),

  /** Permission to manage one commitment. Survives rotation and revocation of the link. */
  receiptGrants: defineTable({
    sessionId: v.id("guestSessions"),
    commitmentId: v.id("commitments"),
    /** Missing on grants from before there were pledges. */
    wishId: v.optional(v.id("wishes")),
    expiresAt: v.number(),
  })
    .index("by_session_and_commitment", ["sessionId", "commitmentId"])
    .index("by_session_and_wish", ["sessionId", "wishId"])
    .index("by_session", ["sessionId"])
    .index("by_commitment", ["commitmentId"])
    .index("by_expiry", ["expiresAt"]),

  /**
   * Private links that let another browser manage one commitment as well. Each works once, and is
   * deleted when its time is up.
   */
  recoveries: defineTable({
    commitmentId: v.id("commitments"),
    digest: v.string(),
    expiresAt: v.number(),
    /** The request that used it, which may repeat itself if the answer got lost. */
    usedBy: v.union(v.string(), v.null()),
  })
    .index("by_digest", ["digest"])
    .index("by_commitment", ["commitmentId"]),

  /** Email addresses that guests left with a gift. At most one for each. See convex/lib/contacts.ts. */
  contacts: defineTable({
    commitmentId: v.id("commitments"),
    /** The address, encrypted. */
    sealed: v.string(),
    /** In our emails, so that whoever has one can say which gift they mean. Opens nothing. */
    reference: v.string(),
    language,
    /** When the only reminder goes out, or went. Null if they don't want one. */
    remindAt: v.union(v.number(), v.null()),
    /** When the guest last asked for something. */
    usedAt: v.number(),
  })
    .index("by_commitment", ["commitmentId"])
    .index("by_reference", ["reference"])
    .index("by_used", ["usedAt"]),

  /** Emails, sent or not. See convex/mail/outbox.ts. Deleted after a week. */
  outbox: defineTable({
    kind: v.union(v.literal("link"), v.literal("reminder")),
    contactId: v.id("contacts"),
    commitmentId: v.id("commitments"),
    /** The same for the same address, which only we can work out. For counting. */
    recipient: v.string(),
    /** Null if no browser with the gift asked for it. */
    sessionId: v.union(v.id("guestSessions"), v.null()),
    requestKey: v.union(v.string(), v.null()),
    state: v.union(
      v.literal("waiting"),
      v.literal("sent"),
      /** Refused, or given up after many attempts. */
      v.literal("failed"),
      /** Not needed any more. */
      v.literal("dropped"),
    ),
    attempts: v.number(),
    /** What went wrong last, in one word. */
    problem: v.union(v.string(), v.null()),
  })
    .index("by_recipient", ["recipient"])
    .index("by_session", ["sessionId"])
    .index("by_state", ["state"]),

  /** Exactly one row per wish. Every competing reservation reads and writes this row. */
  wishSlots: defineTable({
    wishId: v.id("wishes"),
    /** Whoever has it. Always null for a contribution, which many can have a part in. */
    commitmentId: v.union(v.id("commitments"), v.null()),
    /**
     * Everybody else who has one, if several people can. Kept in this row, so that two people who
     * want the last one also compete for it here.
     */
    others: v.optional(v.array(v.id("commitments"))),
    /** All active pledges for a contribution together. Missing until the first one. */
    pledged: v.optional(v.number()),
    /** We contradict ourselves about this wish. Nobody can choose it until that is sorted out. */
    fault: v.optional(fault),
  })
    .index("by_wish", ["wishId"])
    .index("by_fault", ["fault"]),

  commitments: defineTable({
    wishId: v.id("wishes"),
    optionId: v.id("options"),
    /** The link it came through. Missing on reservations from before we kept this. */
    shareId: v.optional(v.id("shares")),
    /** See shared/commitments.ts. */
    state: v.union(
      v.literal("reserved"),
      v.literal("bought"),
      v.literal("cancelled"),
      v.literal("released"),
    ),
    /** Only for a contribution, in the minor units of its target. The guest can change it. */
    pledged: v.optional(v.number()),
    /** Only if the guest left one for the organiser. Goes when they let go of the gift. */
    guestName: v.optional(v.string()),
    revision: v.number(),
    /** What the guest agreed to. Later edits by the owner never change it. */
    snapshot: v.object({
      wishTitle: v.string(),
      optionLabel: v.string(),
      price: v.union(price, v.null()),
      kind: publicKind,
      terms,
      /** Both only leave the server while the guest can still open the list. */
      offers: v.optional(v.array(offer)),
      listTitle: v.optional(v.string()),
    }),
  })
    .index("by_wish", ["wishId"])
    .index("by_wish_and_state", ["wishId", "state"]),

  /**
   * The texts of an idea in another language, for whoever reads that one. Made when somebody first
   * needs them, and never changed by anything that guests choose. See convex/lib/translations.ts.
   */
  translations: defineTable({
    accountId: v.id("accounts"),
    /** An idea on a list, or a private one. */
    of: v.union(v.id("wishes"), v.id("privateIdeas")),
    language,
    /** Null if the text is the same in both languages. */
    texts: v.array(v.object({ from: v.string(), to: v.union(v.string(), v.null()) })),
    /** Whoever is translating the rest right now has this as well. */
    ticket: v.union(v.string(), v.null()),
    /** Nobody else starts with the rest before then. */
    restsUntil: v.number(),
  })
    .index("by_of_and_language", ["of", "language"])
    .index("by_account", ["accountId"]),

  /** How much was translated today. */
  translationCounts: defineTable({
    /** Null for everyone together. */
    accountId: v.union(v.id("accounts"), v.null()),
    /** Such as "2027-03-14", in UTC. */
    day: v.string(),
    characters: v.number(),
  }).index("by_account", ["accountId"]),

  /** Completed writes by request key, so a retry returns the first result. */
  operations: defineTable({
    sessionId: v.id("guestSessions"),
    requestKey: v.string(),
    payload: v.string(),
    commitmentId: v.id("commitments"),
  }).index("by_session_and_key", ["sessionId", "requestKey"]),

  /** How the app was used on each day. Nothing in it says who or which list, so it can stay. */
  dailyFigures: defineTable({
    /** Such as "2027-03-14", in UTC. */
    day: v.string(),
    /** By the names in shared/figures.ts. */
    counts: v.record(v.string(), v.number()),
    /** About the lists that were first shared on this day. Missing until that was a week ago. */
    outcome: v.optional(outcomeSums),
    /** About organisers whose first list proved useful on this day. Missing until 30 days later. */
    comeback: v.optional(comebackSums),
  }).index("by_day", ["day"]),

  /** Things to count that no other table shows. Deleted after a week. */
  happenings: defineTable({ figure: happening }),

  /** When each scheduled job last ran. */
  jobRuns: defineTable({
    job: v.string(),
    startedAt: v.number(),
    finishedAt: v.union(v.number(), v.null()),
  }).index("by_job", ["job"]),

  /** Requests by guests that got no answer. */
  failures: defineTable({
    /** The guest's browser got this too. */
    requestId: v.string(),
    /** Such as "POST /api/guest/reservations", without anything that says which list. */
    route: v.string(),
  }).index("by_request", ["requestId"]),

  /**
   * What guests reported about links. The same thing reported again is counted here, and nothing
   * says who it was.
   */
  reports: defineTable({
    shareId: v.id("shares"),
    reason: reportReason,
    wishId: v.union(v.id("wishes"), v.null()),
    /** Shops of that idea, without the rest of their addresses. */
    hosts: v.array(v.string()),
    times: v.number(),
    lastAt: v.number(),
    resolution: v.union(v.literal("suspended"), v.literal("dismissed"), v.null()),
    resolvedAt: v.union(v.number(), v.null()),
  })
    .index("by_share_and_resolution", ["shareId", "resolution"])
    .index("by_resolution_and_last", ["resolution", "lastAt"])
    .index("by_resolved", ["resolvedAt"]),

  /** What operators did. */
  auditEvents: defineTable({
    /** Their ID at Clerk. */
    operator: v.string(),
    action: auditAction,
    /** The public ID of a link, or the name of a job. */
    subject: v.union(v.string(), v.null()),
  }),
});
