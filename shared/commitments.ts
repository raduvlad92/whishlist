/**
 * What can happen to a gift someone has taken on. "cancelled" means that the organiser ended it, and
 * "released" that the guest did or has seen what the organiser did. Choosing again starts over.
 */
export type CommitmentState = "reserved" | "bought" | "cancelled" | "released";

/** What still counts. Then nobody else can have it. */
export const HELD = ["reserved", "bought"] as const satisfies CommitmentState[];
export const isHeld = (state: CommitmentState) => HELD.some((held) => held === state);

/** For one contribution. Everything that shows or checks it reads all of them at once. */
export const MAX_PLEDGES = 200;

/** How many people can get an idea, each one of their own. "any" is for as many as want to. */
export type Copies = number | "any";

/** How many more people can get one. */
export function copiesLeft(copies: Copies, taken: number): Copies {
  // As with pledges, everything that shows or checks them reads all of them at once.
  if (copies === "any") return taken < MAX_PLEDGES ? "any" : 0;
  return Math.max(0, copies - taken);
}

/** A guest may leave a name for the organiser. A first name, a nickname or "Leo's aunt" is enough. */
export const GUEST_NAME_LENGTH = 40;

export const COMMITMENT_ACTIONS = ["confirm", "undo", "release"] as const;
export type CommitmentAction = (typeof COMMITMENT_ACTIONS)[number];

/**
 * A bought gift cannot be released directly. The guest first says it was not bought after all, so
 * a slip can never reopen a gift that someone already has at home.
 */
const TRANSITIONS: Record<CommitmentAction, { from: CommitmentState[]; to: CommitmentState }> = {
  confirm: { from: ["reserved"], to: "bought" },
  undo: { from: ["bought"], to: "reserved" },
  release: { from: ["reserved", "cancelled"], to: "released" },
};

export function nextState(
  state: CommitmentState,
  action: CommitmentAction,
): CommitmentState | null {
  const { from, to } = TRANSITIONS[action];
  return from.includes(state) ? to : null;
}
