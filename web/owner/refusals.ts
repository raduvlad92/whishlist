import { ConvexError } from "convex/values";
import type { Refusal } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";

/** Why the server turned a change down, or null if something else went wrong. */
export function refusalOf(error: unknown): Refusal | null {
  return error instanceof ConvexError ? (error.data as { code: Refusal }).code : null;
}

export function explain(error: unknown): string {
  switch (refusalOf(error)) {
    case "limit":
      return m.limit_reached();
    case "not_found":
      return m.gone();
    case "kind_locked":
      return m.kind_locked();
    case "target_locked":
      return m.edit_conflict();
    case "links_changed":
      return m.links_changed();
    case "other_currency":
      return m.other_currency();
    case "account_deleted":
      return m.gone();
    default:
      return m.save_failed();
  }
}
