/** What can happen to a gift someone has taken on. Releasing is final: choosing again starts over. */
export type CommitmentState = "reserved" | "bought" | "released";

export const COMMITMENT_ACTIONS = ["confirm", "undo", "release"] as const;
export type CommitmentAction = (typeof COMMITMENT_ACTIONS)[number];

/**
 * A bought gift cannot be released directly. The guest first says it was not bought after all, so
 * a slip can never reopen a gift that someone already has at home.
 */
const TRANSITIONS: Record<CommitmentAction, { from: CommitmentState; to: CommitmentState }> = {
  confirm: { from: "reserved", to: "bought" },
  undo: { from: "bought", to: "reserved" },
  release: { from: "reserved", to: "released" },
};

export function nextState(state: CommitmentState, action: CommitmentAction): CommitmentState | null {
  const { from, to } = TRANSITIONS[action];
  return state === from ? to : null;
}
