import { afterEach, expect, test, vi } from "vitest";
import { endOf, lastDayBefore } from "../../web/owner/dates.ts";

afterEach(() => vi.unstubAllEnvs());

test("a day ends at midnight where the organiser is", () => {
  const ends = [
    ["Europe/Berlin", "2027-03-14", "2027-03-14T23:00:00.000Z"],
    // Clocks go forward, so this day has only 23 hours.
    ["Europe/Berlin", "2027-03-28", "2027-03-28T22:00:00.000Z"],
    ["Europe/Bucharest", "2027-12-31", "2027-12-31T22:00:00.000Z"],
    // Clocks go forward at midnight here, so the next day starts at one.
    ["America/Santiago", "2027-09-04", "2027-09-05T04:00:00.000Z"],
    ["Pacific/Auckland", "2028-02-29", "2028-02-29T11:00:00.000Z"],
  ] as const;
  for (const [zone, day, end] of ends) {
    vi.stubEnv("TZ", zone);
    expect(new Date(endOf(day)).toISOString()).toBe(end);
    expect(lastDayBefore(endOf(day))).toBe(day);
  }
});
