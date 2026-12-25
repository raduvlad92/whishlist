const KEY = "last-list";

/** The list this tab came from, so that "My gifts" can lead back to it. */
export function rememberList(publicId: string) {
  try {
    sessionStorage.setItem(KEY, publicId);
  } catch {
    // The browser's own Back button does the same.
  }
}

export function lastList(): string | null {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
