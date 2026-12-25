import { expect, test } from "vitest";
import { byRelevance, hasPassed, nextOccasion } from "../../shared/lists.ts";

const TODAY = "2026-12-25";

test("a day has passed only once it is over", () => {
  expect(hasPassed({ occasionDate: "2026-12-24" }, TODAY)).toBe(true);
  expect(hasPassed({ occasionDate: TODAY }, TODAY)).toBe(false);
  expect(hasPassed({ occasionDate: null }, TODAY)).toBe(false);
});

test("what comes next is first, and what is over is last", () => {
  const dates = ["2026-11-02", null, "2027-03-14", "2026-12-24", TODAY, "2026-12-31"];
  const lists = dates.map((occasionDate, id) => ({ id, occasionDate }));
  const order = byRelevance(lists, TODAY).map(({ occasionDate }) => occasionDate);
  expect(order).toEqual([TODAY, "2026-12-31", "2027-03-14", null, "2026-12-24", "2026-11-02"]);
});

test.each([
  // Not this year's again, even if it is still to come.
  ["2027-03-14", "2028-03-14"],
  ["2026-03-14", "2027-03-14"],
  ["2026-12-24", "2027-12-24"],
  // An old list, before and after the day in the current year.
  ["2019-12-31", "2026-12-31"],
  ["2019-12-25", TODAY],
  ["2019-03-14", "2027-03-14"],
  ["2024-02-29", "2027-02-28"],
  ["2027-02-28", "2028-02-28"],
])("after %s comes %s", (date, next) => {
  expect(nextOccasion(date, TODAY)).toBe(next);
});
