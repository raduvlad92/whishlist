import { expect, test } from "vitest";
import { assess, type Idea, type Row } from "../../shared/pasteReview.ts";

const row = (position: number, title: string, url: string, changes: Partial<Row> = {}): Row => ({
  position,
  title,
  url,
  accepted: false,
  skipped: false,
  wishId: null,
  ...changes,
});
const MOON = "https://example.com/moon";
const puzzle: Idea = {
  id: "puzzle",
  title: "One space puzzle",
  options: [
    { id: "moon", label: "Moon", offers: [{ url: MOON }] },
    { id: "mars", label: "Mars", offers: [] },
  ],
};
const statuses = (rows: Row[], ideas: Idea[] = []) => assess(rows, ideas).map((a) => a.status);

test("a row is ready once it has a name and a usable link, or was accepted without one", () => {
  expect(
    statuses([
      row(1, "Moon", MOON),
      row(2, "", "https://example.com/2"),
      row(3, "Old shop", "http://example.com/3"),
      row(4, "A football", ""),
      row(5, "A ball", "", { accepted: true }),
      row(6, "", "", { accepted: true }),
      row(7, "Old shop", "http://example.com/3", { accepted: true }),
    ]),
  ).toEqual(["ready", "unnamed", "bad_link", "no_link", "ready", "unnamed", "bad_link"]);
});

test("the same link or name as an idea is pointed out, down to the option", () => {
  const [link, name, title] = assess(
    [
      row(1, "Something else", MOON),
      row(2, "MARS!", "https://example.com/mars"),
      row(3, "One  Space Puzzle", "https://example.com/3"),
    ],
    [puzzle],
  );
  const idea = { id: "puzzle", title: "One space puzzle" };
  expect(link?.match).toEqual({ sameLink: true, idea: { ...idea, optionId: "moon" }, row: null });
  expect(name?.match).toEqual({ sameLink: false, idea: { ...idea, optionId: "mars" }, row: null });
  expect(title?.match).toMatchObject({ sameLink: false, idea });
});

test("only a repeated row is held back, and only while the first one is undecided", () => {
  const first = row(1, "Moon", MOON);
  const second = row(2, "Moon again", MOON);
  expect(assess([first, second], [])).toEqual([
    { status: "ready", match: null },
    { status: "duplicate", match: { sameLink: true, idea: null, row: 1 } },
  ]);
  expect(statuses([{ ...first, skipped: true }, second])).toEqual(["skipped", "ready"]);
  expect(statuses([first, { ...second, accepted: true }])).toEqual(["ready", "ready"]);
  expect(statuses([{ ...first, wishId: "puzzle" }, second], [puzzle])).toEqual([
    "added",
    "duplicate",
  ]);
});

test("sizes of the same product stay separate rows, and names of nothing never match", () => {
  const sizes = [
    row(1, "Blue jumper", `${MOON}?size=128`),
    row(2, "Blue jumper", `${MOON}?size=140`),
  ];
  expect(assess(sizes, [])[1]?.match).toEqual({ sameLink: false, idea: null, row: 1 });
  expect(statuses([row(1, "", `${MOON}?id=1`), row(2, "", `${MOON}?id=2`)])).toEqual([
    "unnamed",
    "unnamed",
  ]);
});

test("while the shop is asked, a row waits, unless its link already says that it repeats something", () => {
  const waiting = { lookupId: "lookup" };
  const moon = row(1, "Moon", "https://example.com/m", waiting);
  expect(statuses([moon], [puzzle])).toEqual(["fetching"]);
  expect(statuses([row(1, "", "https://example.com/m", waiting)])).toEqual(["fetching"]);
  expect(statuses([row(1, "Moon", MOON, waiting)], [puzzle])).toEqual(["duplicate"]);
  // Kept although it repeats something. The name can still change.
  expect(statuses([row(1, "Moon", MOON, { ...waiting, accepted: true })], [puzzle])).toEqual([
    "fetching",
  ]);
  expect(statuses([{ ...moon, skipped: true }])).toEqual(["skipped"]);
  expect(statuses([{ ...moon, lookupId: undefined }], [puzzle])).toEqual(["duplicate"]);
});
