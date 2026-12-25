import type { Receipt } from "../../shared/contracts.ts";
import type { PublicKind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { amountOf } from "../ui/words.ts";

/**
 * What to call each step of taking on a gift. Nobody buys an afternoon at the planetarium. Pledges
 * have no such steps, see OwnPledge.
 */
export const wordsFor = (kind: PublicKind) =>
  kind === "experience"
    ? {
        nextStep: m.reserved_next_step_experience(),
        confirm: m.confirm_experience(),
        done: m.arranged_title(),
        doneAnnouncement: m.arranged_announcement(),
        undo: m.undo_experience(),
        withdrawn: m.withdrawn_experience(),
        withdrawnDone: m.withdrawn_arranged(),
        uncertain: m.uncertain_experience(),
        justLooking: m.just_looking_website(),
      }
    : {
        nextStep: kind === "surprise" ? m.reserved_next_step_surprise() : m.reserved_next_step(),
        confirm: m.confirm(),
        done: m.bought_title(),
        doneAnnouncement: m.bought_announcement(),
        undo: m.undo(),
        withdrawn: m.withdrawn(),
        withdrawnDone: m.withdrawn_bought(),
        uncertain: m.uncertain(),
        justLooking: m.just_looking(),
      };

/** What to say after an answer from the server. */
export function announcement({ kind, state, pledge, optionLabel, wishTitle }: Receipt): string {
  if (pledge) {
    if (state === "released") return m.unpledged();
    return m.pledged_announcement({ amount: amountOf(pledge.amount), next: m.no_money_moves() });
  }
  const words = wordsFor(kind);
  if (state === "released") return m.released();
  if (state === "bought") return words.doneAnnouncement;
  const option = [wishTitle, optionLabel].filter(Boolean).join(", ");
  return m.reserved_announcement({ option, next: words.nextStep });
}
