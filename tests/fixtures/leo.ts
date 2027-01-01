import type { Currency, Price } from "../../shared/money.ts";
import { randomSecret, sha256 } from "../../shared/crypto.ts";

const euro = (amount: number) => ({ amountMinor: amount * 100, currency: "EUR" as Currency });

/**
 * Leo's birthday, from section 3.1 of the PRD. Used by every kind of check and by the local demo.
 * It holds only the puzzle, because most checks are about one gift that one guest gets.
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

/** Leo's list with something that the family can chip in for and that the class never hears about. */
export const withTelescope = {
  wishes: [
    ...leo.wishes,
    {
      kind: "contribution" as const,
      title: "A telescope fund",
      note: "To see the rings of Saturn.",
      mostWanted: false,
      terms: [],
      tags: [],
      options: [{ label: "", price: euro(120), offers: [] }],
    },
  ],
  shares: {
    ...leo.shares,
    // The only option of the fund has no name.
    family: { ...leo.shares.family, optionLabels: [...leo.shares.family.optionLabels, ""] },
    leo: { ...leo.shares.leo, optionLabels: [...leo.shares.leo.optionLabels, ""] },
  },
};

/** Leo's list with the rule from the PRD that keeps Galaxy from the class: at most 15 euros. */
export const withCap = {
  wishes: leo.wishes,
  shares: { ...leo.shares, class: { ...leo.shares.class, cap: euro(15) } },
};

/** When the shops of the ideas below showed their prices. */
export const SEEN = {
  first: Date.parse("2026-12-20T10:00:00Z"),
  second: Date.parse("2026-12-24T10:00:00Z"),
};

const [puzzle] = leo.wishes;
const [moon, ...others] = puzzle!.options;

/** Leo's list, where both shops showed what Moon costs, and another one the price of the socks. */
export const withSeenPrices = {
  wishes: [
    {
      ...puzzle!,
      options: [
        {
          ...moon!,
          offers: moon!.offers.map((offer, index) => ({
            ...offer,
            seenAt: index === 0 ? SEEN.first : SEEN.second,
          })),
        },
        ...others,
      ],
    },
    {
      kind: "exact" as const,
      title: "Warm socks",
      note: null,
      mostWanted: false,
      terms: [],
      tags: [],
      options: [
        {
          label: "Size 32",
          price: euro(13),
          offers: [{ url: "https://www.example.org/socks", price: null, seenAt: SEEN.first }],
        },
      ],
    },
  ],
  shares: {
    ...leo.shares,
    class: {
      ...leo.shares.class,
      cap: euro(15),
      optionLabels: [...leo.shares.class.optionLabels, "Size 32"],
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

type ShareSpec = (typeof leo.shares)["class" | "family" | "leo"] & { cap?: Price };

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

/** Something that several people can get, on all of Leo's links. */
export const withSocks = (copies: number | "any") => {
  const all = { optionLabels: [""] };
  return {
    wishes: [{ ...simpleWish("Warm socks"), copies }],
    shares: {
      class: { ...leo.shares.class, ...all },
      family: { ...leo.shares.family, ...all },
      leo: { ...leo.shares.leo, ...all },
    },
  };
};
