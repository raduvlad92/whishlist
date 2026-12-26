/**
 * What can happen to a gift someone has taken on. "cancelled" means that the organiser ended it, and
 * "released" that the guest did or has seen what the organiser did. Choosing again starts over.
 */
export type CommitmentState = "reserved" | "bought" | "cancelled" | "released";

/** Whether it still counts. Then nobody else can have it. */
export const isHeld = (state: CommitmentState) => state === "reserved" || state === "bought";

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

export function nextState(state: CommitmentState, action: CommitmentAction): CommitmentState | null {
  const { from, to } = TRANSITIONS[action];
  return from.includes(state) ? to : null;
}
