import { expect, test } from "vitest";
import {
  emptyOffer,
  fieldsOf,
  readFields,
  type WishFields,
  withKind,
} from "../../web/owner/wishForm.ts";

const jumper: WishFields = { ...fieldsOf(null, "EUR"), title: "Jumper" };
const [row] = jumper.options;
const sized = {
  ...jumper,
  options: [{ ...row!, label: "Size 128", offers: [{ ...emptyOffer(), url: "not a link" }] }],
};

test("details of one thing become what matters about anything like it", () => {
  const similar = withKind(sized, "similar");
  expect(similar.terms.must).toBe("Size 128");
  // What was typed there before is not replaced.
  const written = { ...sized, terms: { ...sized.terms, must: "Warm" } };
  expect(withKind(written, "similar").terms.must).toBe("Warm");
  expect(withKind(similar, "exact").options[0]!.label).toBe("Size 128");
});

test("only what belongs to the type is checked and saved", () => {
  expect(readFields(sized).wish).toBeNull();
  // A surprise has no shops, so an unfinished link cannot be in the way.
  const surprise = withKind(sized, "surprise");
  const terms = { ...surprise.terms, likes: " Bees ", avoid: " ", must: "Warm" };
  expect(readFields({ ...surprise, terms }).wish).toMatchObject({
    kind: "surprise",
    terms: [{ name: "likes", text: "Bees" }],
    options: [{ label: "", offers: [] }],
  });
});

test("a contribution needs a target and has no shops", () => {
  const fund = withKind(sized, "contribution");
  const { wish, errors } = readFields(fund);
  expect(wish).toBeNull();
  expect(errors.options[row!.key]!.amount).toBe("Say how much is needed in total.");
  const options = [{ ...fund.options[0]!, amount: "120" }];
  expect(readFields({ ...fund, options }).wish).toMatchObject({
    kind: "contribution",
    terms: [],
    options: [{ label: "", price: { amountMinor: 12_000, currency: "EUR" }, offers: [] }],
  });
});

test("something similar needs to say what matters", () => {
  const { wish, errors } = readFields(withKind(jumper, "similar"));
  expect(wish).toBeNull();
  expect(errors.must).toBeDefined();
  expect(readFields(withKind(jumper, "experience")).wish).toMatchObject({ terms: [] });
});
