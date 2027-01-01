import { type Language, LANGUAGE_IN_LINK } from "../../shared/languages.ts";
import { m } from "../paraglide/messages.js";

/** Phones have a menu for passing things on to other apps. Most desktop browsers do not. */
export const canShare = "share" in navigator;

/**
 * An address to pass on. The secret comes after the #, so browsers never send it, and `language`
 * is for the preview that chats show.
 */
export function addressToShare(path: string, secret: string, language: Language): string {
  const preview = language === "en" ? "" : `?${LANGUAGE_IN_LINK}=${language}`;
  return `${location.origin}${path}${preview}#${secret}`;
}

/** Opens the menu of the phone. Nothing about the list, because some apps show this title. */
export const openMenu = (url: string) => navigator.share({ title: m.share_title(), url });

/**
 * Passes on an address that is still being made. Whatever goes wrong here, the next page has the
 * address and the same buttons, so it only tells whether the address was copied.
 */
export async function passOn(address: Promise<string>): Promise<"copied" | null> {
  try {
    if (canShare) {
      await openMenu(await address);
      return null;
    }
    const text = address.then((url) => new Blob([url], { type: "text/plain" }));
    // Without a clipboard nobody waits for this one, and its failure is shown elsewhere.
    text.catch(() => undefined);
    await navigator.clipboard.write([new ClipboardItem({ "text/plain": text })]);
    return "copied";
  } catch {
    return null;
  }
}
