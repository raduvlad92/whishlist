/**
 * What somebody has to look into. Anyone can read these at /healthz, so they must not say more than
 * the kind of problem. docs/deployment.md says what to do about each.
 */
export type Attention =
  /** Everything is switched off, and somebody has to switch it on again. See shared/pauses.ts. */
  | "paused"
  /** Somebody else could have been given a gift that was already taken. */
  | "allocation"
  /** Something of one list turned up on a link of another. */
  | "exposure"
  /** A guest reported a link, and nobody has looked at it yet. */
  | "open_report"
  /** Several requests by guests failed within the last hour. */
  | "guest_errors"
  /** A scheduled job did not finish. */
  | "overdue_jobs"
  /** An account that was deleted still has data. */
  | "deletion_stuck"
  /** An account was deleted, but its email address is still at Clerk. */
  | "sign_in_left"
  /** Emails to guests don't get through, or there were as many as we may send in a day. */
  | "mail_failing"
  /** We could not read a single page of any shop for a day. */
  | "shops_failing";

/** `ok` is about right now: whether the app answers at all. */
export type Health = { ok: boolean; attention: Attention[] };
