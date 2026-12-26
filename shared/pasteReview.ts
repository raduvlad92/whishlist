import { parseShopLink } from "./shopLink.ts";

/** One pasted row, as far as deciding about it goes. */
export type Row = {
  position: number;
  title: string;
  url: string;
  /** The organiser looked at it and wants it despite a missing link or a similar idea. */
  accepted: boolean;
  skipped: boolean;
  /** The idea it ended up in. */
  wishId: string | null;
  /** Set while we look at the shop's page. */
  lookupId?: string | undefined;
};

export type Idea = {
  id: string;
  title: string;
  options: { id: string; label: string; offers: { url: string }[] }[];
};

export type RowStatus =
  | "added"
  | "skipped"
  /** It has a link, but not one we can send guests to. */
  | "bad_link"
  | "no_link"
  | "duplicate"
  /** Its name and price may be about to come from the shop. */
  | "fetching"
  | "unnamed"
  | "ready";

/** What a row seems to repeat: an idea on the list, or an earlier row that is still undecided. */
export type Match = { sameLink: boolean } & (
  { idea: { id: string; title: string; optionId: string }; row: null } | { idea: null; row: number }
);

export type Assessment = { status: RowStatus; match: Match | null };

export const isDecided = ({ skipped, wishId }: Pick<Row, "skipped" | "wishId">) =>
  skipped || wishId !== null;

/**
 * Where each row stands. It is worked out from the current list every time and never stored, so it
 * cannot be out of date when the organiser adds something.
 */
export function assess(rows: Row[], ideas: Idea[]): Assessment[] {
  return rows.map((row) => {
    if (row.wishId !== null) return { status: "added", match: null };
    if (row.skipped) return { status: "skipped", match: null };
    if (row.url && !parseShopLink(row.url)) return { status: "bad_link", match: null };
    if (!row.accepted && !row.url) return { status: "no_link", match: null };
    const earlier = rows.filter((other) => other.position < row.position && !isDecided(other));
    const find = (what: "link" | "name") =>
      row.accepted ? null : matchIn(row, ideas, earlier, what);
    // The same link says more than the same name, wherever it is found.
    const sameLink = find("link");
    if (sameLink) return { status: "duplicate", match: sameLink };
    if (row.lookupId) return { status: "fetching", match: null };
    const sameName = find("name");
    if (sameName) return { status: "duplicate", match: sameName };
    return { status: row.title ? "ready" : "unnamed", match: null };
  });
}

function matchIn(row: Row, ideas: Idea[], earlier: Row[], what: "link" | "name"): Match | null {
  const sameLink = what === "link";
  for (const { id, title, options } of ideas) {
    const option = options.find(({ label, offers }) =>
      sameLink
        ? offers.some(({ url }) => url === row.url)
        : isSameName(row.title, title) || isSameName(row.title, label),
    );
    if (option) return { sameLink, idea: { id, title, optionId: option.id }, row: null };
  }
  const other = earlier.find(({ url, title }) =>
    sameLink ? url === row.url : isSameName(row.title, title),
  );
  return other ? { sameLink, idea: null, row: other.position } : null;
}

const isSameName = (a: string, b: string) =>
  simplified(a) !== "" && simplified(a) === simplified(b);
const simplified = (name: string) =>
  name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
