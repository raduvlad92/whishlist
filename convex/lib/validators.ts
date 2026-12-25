import { v } from "convex/values";

export const currency = v.union(
  v.literal("EUR"),
  v.literal("RON"),
  v.literal("GBP"),
  v.literal("USD"),
);

export const price = v.object({ amountMinor: v.number(), currency });
