/** A list someone started before signing in. It exists only in this browser. */
export type Draft = {
  /** Sent along when saving, so that repeated attempts still create one list. */
  key: string;
  savedAt: number;
  title: string;
  profileName: string;
  /** One idea per line, exactly as typed. */
  ideas: string;
};

const KEY = "draft";
const RESUME_KEY = "save-draft-after-sign-in";
const LIFETIME = 24 * 60 * 60 * 1000;

export const emptyDraft = (): Draft => ({
  key: crypto.randomUUID(),
  savedAt: Date.now(),
  title: "",
  profileName: "",
  ideas: "",
});

export const isEmpty = ({ title, profileName, ideas }: Draft) => !(title || profileName || ideas);

export function readDraft(): Draft | null {
  try {
    const draft = JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft | null;
    if (draft && draft.savedAt + LIFETIME > Date.now()) return draft;
    localStorage.removeItem(KEY);
  } catch {
    // Storage is blocked or holds something unreadable. Start fresh.
  }
  return null;
}

/** Returns false if this browser cannot keep the draft, such as in some private windows. */
export function writeDraft(draft: Draft): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function discardDraft(): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    // Nothing was stored.
  }
}

/**
 * Remembers that this tab went to sign in because of this draft. Any other draft found after a
 * sign-in could be someone else's on a shared computer, and is never saved without asking.
 */
export function saveAfterSignIn(draft: Draft): void {
  try {
    sessionStorage.setItem(RESUME_KEY, draft.key);
  } catch {
    // They will have to press Save once more.
  }
}

/** True once, for the draft that sent this tab to sign in. */
export function takeResume(draft: Draft): boolean {
  try {
    const matches = sessionStorage.getItem(RESUME_KEY) === draft.key;
    sessionStorage.removeItem(RESUME_KEY);
    return matches;
  } catch {
    return false;
  }
}
