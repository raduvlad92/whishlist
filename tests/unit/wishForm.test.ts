import { expect, test } from "vitest";
import {
  emptyOffer,
  fieldsOf,
  type OfferRow,
  type OptionRow,
  canRepeat,
  linkIn,
  readFields,
  seenAt,
  type WishFields,
  withKind,
  withLink,
  withProduct,
  withTitleFrom,
} from "../../web/owner/wishForm.ts";

const jumper: WishFields = { ...fieldsOf(null, "EUR"), title: "Jumper" };
const [row] = jumper.options;
const sized = {
  ...jumper,
  options: [{ ...row!, label: "Size 128", offers: [{ ...emptyOffer(), url: "not a link" }] }],
};

/** The date that belongs to the price of the only shop. */
const dateOf = ({ options, currency }: WishFields) =>
  seenAt(options[0]!.offers[0]!, options[0]!.amount, currency);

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

test("a price has its date for as long as the form says what the shop showed", () => {
  const url = "https://www.tchibo.de/products/1/socks";
  const saved = {
    ...jumper,
    options: [
      {
        ...row!,
        amount: "12.99",
        offers: [
          {
            ...emptyOffer(),
            url,
            seen: { at: 1_000, url, price: { amountMinor: 1_299, currency: "EUR" as const } },
          },
        ],
      },
    ],
  };
  const dateWith = (option: Partial<OptionRow>, offer: Partial<OfferRow> = {}, more = {}) => {
    const [first] = saved.options;
    const offers = [{ ...first!.offers[0]!, ...offer }];
    const changed = { ...saved, ...more, options: [{ ...first!, offers, ...option }] };
    return dateOf(changed);
  };
  expect(dateWith({})).toBe(1_000);
  expect(dateWith({ amount: "12,99" }, { url: `${url}?utm_source=chat` })).toBe(1_000);
  expect(dateWith({ amount: "" }, { amount: "12.99" })).toBe(1_000);
  expect(dateWith({ amount: "" })).toBeUndefined();
  expect(dateWith({ amount: "13" })).toBeUndefined();
  expect(dateWith({}, { amount: "13" })).toBeUndefined();
  expect(dateWith({}, { url: `${url}-red` })).toBeUndefined();
  expect(dateWith({}, {}, { currency: "RON" })).toBeUndefined();
});

const LINK = "https://toys.example/train";
const train = {
  title: "Train",
  about: "It is red.",
  price: { amountMinor: 1_299, currency: "USD" as const },
};
/** An idea with one option that has these links, each with its amount. */
const linked = (rest: Partial<WishFields>, amount: string, ...links: [string, string][]) => {
  const offers = links.map(([url, amount], i) => ({ ...emptyOffer(), key: `${i}`, url, amount }));
  const fields = { ...fieldsOf(null, "EUR"), ...rest };
  return { ...fields, options: [{ ...fields.options[0]!, amount, offers }] };
};
const filled = (fields: WishFields, key = "0", product = train) =>
  withProduct(fields, key, LINK, product, 5);

/** However the language of this machine writes it. */
const AMOUNT = expect.stringMatching(/^12[.,]99$/);

test("what a shop's page says goes where nothing was typed yet", () => {
  const empty = filled(linked({}, "", [`${LINK}?utm_source=x`, ""]));
  expect(empty).toMatchObject({ title: "Train", note: "It is red.", currency: "USD" });
  expect(empty.options[0]).toMatchObject({ label: "", amount: AMOUNT });
  const [offer] = empty.options[0]!.offers;
  expect(offer).toMatchObject({ amount: "", seen: { at: 5, url: LINK, price: train.price } });
  expect(dateOf(empty)).toBe(5);

  const typed = filled(linked({ title: "Mine", note: "Blue!" }, "10", [LINK, ""]));
  expect(typed).toMatchObject({ title: "Mine", note: "Blue!", currency: "EUR" });
  // An amount in another currency has no place beside the one that is there.
  expect(typed.options[0]).toMatchObject({ amount: "10", offers: [{ amount: "" }] });
  expect(dateOf(typed)).toBeUndefined();
});

test("another shop only gets a price of its own if it is another one", () => {
  const dollars = { currency: "USD" as const };
  const two = (usual: string, own = "") =>
    filled(linked(dollars, usual, ["https://a.example/1", ""], [LINK, own]), "1").options[0]!;
  expect(two("12,99")).toMatchObject({ amount: "12,99", offers: [{}, { amount: "" }] });
  expect(two("15")).toMatchObject({ amount: "15", offers: [{ amount: "" }, { amount: AMOUNT }] });
  expect(two("15", "11").offers[1]!.amount).toBe("11");
});

test("one of several things gets a name of its own", () => {
  const several = withKind(linked({}, "", [LINK, ""]), "any_one");
  const named = filled(several);
  expect(named).toMatchObject({ title: "", note: "" });
  expect(named.options.map(({ label }) => label)).toEqual(["Train", ""]);
});

test("an answer about a link that is no longer there changes nothing", () => {
  const fields = linked({}, "", ["https://toys.example/kite", ""]);
  expect(filled(fields)).toBe(fields);
  expect(filled(fields, "gone")).toBe(fields);
  const unpriced = filled(linked({}, "", [LINK, ""]), "0", { ...train, price: null as never });
  expect(unpriced).toMatchObject({ title: "Train", currency: "EUR", options: [{ amount: "" }] });
});

test("there is always a place for a link, and it does not count until there is one", () => {
  expect(jumper.options[0]!.offers).toMatchObject([{ url: "", amount: "" }]);
  expect(readFields(jumper).wish).toMatchObject({ copies: 1, options: [{ offers: [] }] });
  expect(withLink(jumper, LINK).options[0]!.offers).toMatchObject([{ url: LINK }]);
  expect(withLink(jumper, "")).toBe(jumper);
});

test("a link that was pasted as the name moves to its own place", () => {
  const empty = { ...jumper, title: "" };
  expect(linkIn(empty, ` ${LINK} `)).toBe(LINK);
  // With words around it, somebody meant to write that.
  expect(linkIn(empty, `Train from ${LINK}`)).toBeNull();
  expect(linkIn(empty, "A very long name for a train")).toBeNull();
  // There is a link already, or the type has none.
  expect(linkIn(withLink(empty, "https://a.example/1"), LINK)).toBeNull();
  expect(linkIn({ ...empty, kind: "surprise" }, LINK)).toBeNull();
  expect(linkIn({ ...empty, kind: "any_one" }, LINK)).toBeNull();
});

test("without an answer from the shop, its link may still say what it is", () => {
  const link = "https://toys.example/products/space-rocket";
  const pasted = withLink({ ...jumper, title: "" }, link);
  const { key } = pasted.options[0]!.offers[0]!;
  expect(withTitleFrom(pasted, key, link).title).toBe("Space rocket");
  expect(withTitleFrom({ ...pasted, title: "Mine" }, key, link).title).toBe("Mine");
  expect(withTitleFrom(pasted, key, "https://toys.example/p/1").title).toBe("");
  const several = withTitleFrom(withKind(pasted, "any_one"), key, link);
  expect(several).toMatchObject({ title: "", options: [{ label: "Space rocket" }, { label: "" }] });
});

test("only what one person gets as a whole can be for several people", () => {
  const several = { ...jumper, copies: 3 };
  expect(readFields(several).wish).toMatchObject({ copies: 3 });
  expect(readFields({ ...several, copies: "any" }).wish).toMatchObject({ copies: "any" });
  const fund = withKind({ ...several, options: [{ ...row!, amount: "120" }] }, "contribution");
  expect(readFields(fund).wish).toMatchObject({ copies: 1 });
  // It is still there for those who switch back.
  expect(withKind(fund, "exact").copies).toBe(3);
  expect(canRepeat("any_one")).toBe(false);
});
