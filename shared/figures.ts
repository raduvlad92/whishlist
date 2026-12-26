/**
 * What is counted about how the app is used, once a day. These are plain numbers: nothing says who
 * it was or which list it was about. See convex/jobs/figures.ts.
 */
export const FIGURES = [
  "accounts",
  "lists",
  "ideas",
  "pastes",
  "pastedLinks",
  /** Pages of shops that gave us a name, and those that did not. */
  "pagesRead",
  "pagesFailed",
  "links",
  "linksOff",
  /** Browsers that opened a link for the first time. */
  "visits",
  "gifts",
  "pledges",
  /** Somebody else was faster, or the idea had changed in the meantime. */
  "conflicts",
  "bought",
  "pledgesChanged",
  "released",
  /** Private links that brought a gift to another browser. */
  "recovered",
  /** Private links sent by email. */
  "linksMailed",
  "reminders",
  /** Times that organisers agreed to see what was chosen. */
  "reveals",
  "closed",
] as const;
export type Figure = (typeof FIGURES)[number];
export type Counts = Record<Figure, number>;

/** Adds up what was counted. A figure that is new was not counted on earlier days. */
export const sumOf = (days: Record<string, number>[]): Counts =>
  Object.fromEntries(
    FIGURES.map((figure) => [figure, days.reduce((sum, day) => sum + (day[figure] ?? 0), 0)]),
  ) as Counts;

/** Of the lists that were shared for the first time, how many somebody chose something from. */
export type Outcome = { shared: number; chosen: number };

/**
 * Of the organisers for whom a list proved useful for the first time, how many added another idea or
 * started another list on one of the 30 days after that.
 */
export type Comeback = { organisers: number; returned: number };
