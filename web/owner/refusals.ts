import { ConvexError } from "convex/values";
import {
  type Limit,
  LIMITS,
  type Refusal,
  type RefusalData,
  roomLeft,
} from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";

const dataOf = (error: unknown): RefusalData | null =>
  error instanceof ConvexError ? (error.data as RefusalData) : null;

/** An error that already says it in words for the people who see it. */
export class Explained extends Error {}

/** Why the server turned a change down, or null if something else went wrong. */
export function refusalOf(error: unknown): Refusal | "limit" | null {
  return dataOf(error)?.code ?? null;
}

export function explain(error: unknown): string {
  if (error instanceof Explained) return error.message;
  const data = dataOf(error);
  switch (data?.code) {
    case "limit":
      return explainLimit(data.limit);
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
    case "paused":
      return m.paused_body();
    case "links_paused":
      return m.links_paused();
    case "picture_gone":
      return m.picture_gone();
    default:
      return m.save_failed();
  }
}

const limitTexts: Record<Limit, (values: { count: number }) => string> = {
  profiles: m.full_people,
  lists: m.full_lists,
  allLists: m.full_all_lists,
  wishesPerList: m.full_ideas,
  optionsPerWish: m.full_options,
  offersPerOption: m.full_shops,
  linksPerList: m.full_links,
  privateIdeas: m.full_private,
  batchesPerList: () => m.full_pastes(),
};
const explainLimit = (limit: Limit) => limitTexts[limit]({ count: LIMITS[limit] });

/** Warns before a limit is reached, and says what helps once it is. Null if there is enough room. */
export function explainRoom(limit: Limit, used: number): string | null {
  const count = roomLeft(limit, used);
  if (count === null) return null;
  return count > 0 ? m.room_left({ count }) : explainLimit(limit);
}
