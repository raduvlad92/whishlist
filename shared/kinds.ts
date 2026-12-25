/** The type of an idea decides what the organiser can say about it and what a guest agrees to. */

export type Kind = "exact" | "any_one" | "similar" | "surprise" | "experience" | "contribution";

/**
 * What people with a link are told. An idea with several options looks like any other product to
 * them, because saying more would give away that their link leaves out some of the options.
 */
export type PublicKind = Exclude<Kind, "any_one">;
export const publicKind = (kind: Kind): PublicKind => (kind === "any_one" ? "exact" : kind);

export const TERM_NAMES = ["must", "likes", "avoid", "where", "when"] as const;
export type TermName = (typeof TERM_NAMES)[number];
/** Something that matters about an idea, in the organiser's words. */
export type Term = { name: TermName; text: string };

/** What can be said about each type, in the order in which it is shown. */
export const TERMS: Record<Kind, TermName[]> = {
  exact: [],
  any_one: [],
  similar: ["must"],
  surprise: ["likes", "avoid"],
  experience: ["where", "when"],
  contribution: [],
};
