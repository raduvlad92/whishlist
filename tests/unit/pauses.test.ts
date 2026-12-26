import { expect, test } from "vitest";
import { readPauses } from "../../shared/pauses.ts";
import { LIMITS, roomLeft } from "../../shared/wishes.ts";

test("the setting is plain words, and a mistake in it switches nothing off", () => {
  expect(readPauses("links, accounts")).toEqual(["links", "accounts"]);
  expect(readPauses(" accounts\nlinks ")).toEqual(["links", "accounts"]);
  expect(readPauses("everything")).toEqual(["everything"]);
  for (const nothing of [undefined, "", "nothing", "link", "Everything", '["links"]']) {
    expect(readPauses(nothing)).toEqual([]);
  }
});

test("there is a warning before a limit is reached, but not long before", () => {
  expect(roomLeft("linksPerList", LIMITS.linksPerList - 3)).toBeNull();
  expect(roomLeft("linksPerList", LIMITS.linksPerList - 2)).toBe(2);
  expect(roomLeft("linksPerList", LIMITS.linksPerList)).toBe(0);
  expect(roomLeft("wishesPerList", LIMITS.wishesPerList - 11)).toBeNull();
  expect(roomLeft("wishesPerList", LIMITS.wishesPerList - 10)).toBe(10);
  // In case a limit is ever lowered.
  expect(roomLeft("lists", LIMITS.lists + 5)).toBe(0);
});
