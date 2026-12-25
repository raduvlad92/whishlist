/** Shows a calendar date. Read and written as UTC, so no time zone can move it by a day. */
export function formatDate(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** Shows the day on which something happened, where the organiser is. */
export const formatDay = (moment: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(moment);
