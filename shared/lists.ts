export type ListState = "draft" | "active" | "closed" | "archived";

/** Whether a list can still be changed and shared. Once that ends, it never comes back. */
export const isOpen = ({ state }: { state: ListState }) => state === "draft" || state === "active";

/**
 * How long guests can still look up what they chose on a list that was closed. After that, we delete
 * whatever says who they are.
 */
export const KEPT_AFTER_CLOSING = 30 * 24 * 60 * 60 * 1000;

type Dated = { occasionDate: string | null };

/** Dates are written like "2027-03-14", so comparing the text compares the days. */
export const hasPassed = ({ occasionDate }: Dated, today: string) =>
  occasionDate !== null && occasionDate < today;

/** What comes next first, then what has no date, then what is over, the most recent one first. */
export function byRelevance<List extends Dated>(lists: List[], today: string): List[] {
  const dated = lists
    .filter(({ occasionDate }) => occasionDate !== null)
    .sort((a, b) => a.occasionDate!.localeCompare(b.occasionDate!));
  return [
    ...dated.filter((list) => !hasPassed(list, today)),
    ...lists.filter(({ occasionDate }) => occasionDate === null),
    ...dated.filter((list) => hasPassed(list, today)).reverse(),
  ];
}

/** The same day a year later, or in whichever year after that is still to come. */
export function nextOccasion(date: string, today: string): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const inYear = (chosen: number) => {
    // The 29th of February exists only every four years. Day 0 is the last one of the month before.
    const last = new Date(Date.UTC(chosen, month, 0)).getUTCDate();
    return [
      String(chosen).padStart(4, "0"),
      String(month).padStart(2, "0"),
      String(Math.min(day, last)).padStart(2, "0"),
    ].join("-");
  };
  const soonest = Math.max(year + 1, Number(today.slice(0, 4)));
  return inYear(soonest) >= today ? inYear(soonest) : inYear(soonest + 1);
}
