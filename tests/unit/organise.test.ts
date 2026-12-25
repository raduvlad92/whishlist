import { expect, test } from "vitest";
import { moveBefore } from "../../shared/order.ts";
import { readTags, uniqueTags } from "../../shared/tags.ts";

test("an item moves in front of another one or to the end", () => {
  const items = ["a", "b", "c", "d"];
  expect(moveBefore(items, "c", "a")).toEqual(["c", "a", "b", "d"]);
  expect(moveBefore(items, "a", "d")).toEqual(["b", "c", "a", "d"]);
  expect(moveBefore(items, "a", null)).toEqual(["b", "c", "d", "a"]);
  expect(moveBefore(items, "b", "c")).toEqual(items);
  expect(moveBefore(items, "b", "b")).toEqual(items);
  expect(items).toEqual(["a", "b", "c", "d"]);
});

test("tags are read from text with commas", () => {
  expect(readTags(" LEGO, rainy   days,, lego ,Büro")).toEqual(["LEGO", "rainy days", "Büro"]);
  expect(readTags(" , ")).toEqual([]);
  expect(uniqueTags(["Books", "books", "BOOKS ", "Outdoor"])).toEqual(["Books", "BOOKS ", "Outdoor"]);
});
