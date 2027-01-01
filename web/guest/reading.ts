import { createContext, useContext } from "react";
import type { ListView, Receipt } from "../../shared/contracts.ts";
import { giftIn, ideaIn, type Reader } from "../../shared/translations.ts";
import { announcement } from "./words.ts";

/** How this guest reads what the organiser wrote. What the server sends is always the original. */
export const ReaderContext = createContext<Reader>((text) => text);

/** What to say after an answer from the server, which knows nothing about translations. */
export function useAnnouncement(): (receipt: Receipt) => string {
  const read = useContext(ReaderContext);
  return (receipt) => announcement(giftIn(read, receipt));
}

/** The list the way a guest sees it. */
export function listIn(read: Reader, list: ListView): ListView {
  if (list.role === "recipient") {
    return { ...list, wishes: list.wishes.map((wish) => ideaIn(read, wish)) };
  }
  return {
    ...list,
    wishes: list.wishes.map((original) => {
      const wish = ideaIn(read, original);
      return wish.status === "mine" ? { ...wish, receipt: giftIn(read, wish.receipt) } : wish;
    }),
    unlistedGifts: list.unlistedGifts.map((gift) => giftIn(read, gift)),
  };
}
