import type { Currency } from "../../shared/money.ts";
import { randomSecret, sha256 } from "../../shared/crypto.ts";

const euro = (amount: number) => ({ amountMinor: amount * 100, currency: "EUR" as Currency });

/**
 * Leo's birthday, from section 3.1 of the PRD. Used by every kind of check and by the local demo.
 * It holds the puzzle for now. The book, planetarium and telescope arrive with their wish types.
 * Two shops sell Moon, one of them for less. Only one is known to sell Galaxy, and none Mars.
 */
export const leo = {
  profileName: "Leo",
  title: "Leo's birthday",
  wishes: [
    {
      kind: "any_one" as const,
      title: "One space puzzle",
      note: "Any of these would make his day.",
      mostWanted: true,
      terms: [],
      tags: ["Maybe from Grandma"],
      options: [
        {
          label: "Moon",
          price: euro(12),
          offers: [
            { url: "https://www.example.com/puzzles/moon?colour=blue", price: null },
            { url: "https://toys.example.org/moon", price: euro(11) },
          ],
        },
        { label: "Mars", price: euro(15), offers: [] },
        {
          label: "Galaxy",
          price: euro(28),
          offers: [{ url: "https://www.example.net/galaxy", price: null }],
        },
      ],
    },
  ],
  shares: {
    class: {
      role: "guest" as const,
      label: "Class parents",
      greeting: "Thanks for coming to the party!",
      optionLabels: ["Moon", "Mars"],
    },
    family: {
      role: "guest" as const,
      label: "Family",
      greeting: null,
      optionLabels: ["Moon", "Mars", "Galaxy"],
    },
    leo: {
      role: "recipient" as const,
      label: "Leo's own view",
      greeting: null,
      optionLabels: ["Moon", "Mars", "Galaxy"],
    },
  },
};

/** An idea that is only a title. */
export const simpleWish = (title: string) => ({
  kind: "exact" as const,
  title,
  note: null,
  mostWanted: false,
  terms: [],
  tags: [],
  options: [{ label: "", price: null, offers: [] }],
});

export type Link = { publicId: string; secret: string };

type ShareSpec = (typeof leo.shares)["class" | "family" | "leo"];

/** Gives each link its own identifiers and returns what a real recipient of the link would hold. */
export async function issueLinks<Name extends string>(shares: Record<Name, ShareSpec>) {
  const links = {} as Record<Name, Link>;
  const rows = [];
  for (const name of Object.keys(shares) as Name[]) {
    const link = { publicId: randomSecret().slice(0, 16), secret: randomSecret() };
    links[name] = link;
    rows.push({
      ...shares[name],
      publicId: link.publicId,
      secretDigest: await sha256(link.secret),
    });
  }
  return { links, rows };
}
