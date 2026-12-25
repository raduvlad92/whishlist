/** Shows a calendar date. Read and written as UTC, so no time zone can move it by a day. */
export function formatDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** What the organiser's calendar says at that moment, written like "2027-03-14". */
function dayOf(moment: Date): string {
  const local = Date.UTC(moment.getFullYear(), moment.getMonth(), moment.getDate());
  return new Date(local).toISOString().slice(0, 10);
}
export const today = () => dayOf(new Date());

/** The first moment of the next day where the organiser is. Not every day has 24 hours. */
export function endOf(day: string): number {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(year, month - 1, date + 1).getTime();
}

/** The day that `endOf` was asked about. */
export const lastDayBefore = (moment: number) => dayOf(new Date(moment - 1));

/** Shows the day on which something happened, where the organiser is. */
export const formatDay = (moment: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(moment);

const DAY = 24 * 60 * 60 * 1000;

/** How far away a date is from here, in the largest unit that still says something. */
export function timeUntil(date: string, locale: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(today())) / DAY);
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  if (Math.abs(days) <= 45) return format.format(days, "day");
  return format.format(Math.round(days / 30.44), "month");
}
