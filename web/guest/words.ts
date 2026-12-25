import type { PublicKind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";

/** What to call each step of taking on a gift. Nobody buys an afternoon at the planetarium. */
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
