import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api } from "../../convex/_generated/api.js";
import type { LinkAnswer } from "../../shared/edits.ts";
import type { Limit, Refusal } from "../../shared/wishes.ts";
import type { Link } from "../fixtures/leo.ts";
import { setup } from "./setup.ts";

type OwnList = NonNullable<FunctionReturnType<typeof api.owner.lists.get>>;
export type OwnWish = OwnList["wishes"][number];
export type ListFields = FunctionArgs<typeof api.owner.lists.create>["list"];
type WishFields = FunctionArgs<typeof api.owner.wishes.update>["wish"];

export const refused = (code: Refusal) => ({ data: { code } });
export const refusedMore = (limit: Limit) => ({ data: { code: "limit", limit } });
/** An option with nothing filled in. */
export const plain = { id: null, label: "", price: null, offers: [] };
/** A link with nothing filled in that is optional. */
export const plainLink = { greeting: null, expiresAt: null, language: null, cap: null };
/** An idea that is only a title. */
export const simpleWish = (title: string) => {
  const kind = "exact" as const;
  const extras = { note: null, mostWanted: false, terms: [], tags: [] };
  return { kind, title, ...extras, options: [plain] };
};
export const party: ListFields = {
  title: "Party",
  profileName: "Leo",
  currency: "EUR",
  occasionDate: null,
  theme: "calm",
};

/** The part of an idea that its form saves. It never says when a shop showed a price. */
export function editable(wish: Omit<OwnWish, "id" | "revision">) {
  const { kind, title, note, mostWanted, terms, tags, copies } = wish;
  const options = wish.options.map(({ offers, ...option }) => ({
    ...option,
    offers: offers.map(({ id, url, price }) => ({ id, url, price })),
  }));
  return { kind, title, note, mostWanted, terms, tags, copies, options };
}

/** Leo's list, its organiser, and a second organiser who has nothing to do with it. */
export async function withOwners(fixture?: Parameters<typeof setup>[0]) {
  const context = await setup(fixture);
  const { t, listId } = context;
  const owner = t.withIdentity({ tokenIdentifier: "owner" });
  const stranger = t.withIdentity({ tokenIdentifier: "stranger" });
  await stranger.mutation(api.owner.account.ensure, {});

  const list = async () => (await owner.query(api.owner.lists.get, { listId }))!;
  const puzzle = async () => (await list()).wishes[0]!;
  /** What the form sends if nothing is ticked or unticked: every link shows the change. */
  const everywhere = async (wishId: string): Promise<LinkAnswer[]> =>
    (await owner.query(api.owner.shares.forWish, { wishId })).map(({ id: shareId }) => ({
      shareId,
      shown: true,
      added: [],
    }));
  /** Saves the puzzle the way the form does: everything as it is, except for what changed. */
  const editPuzzle = async (
    change: (wish: OwnWish) => Partial<WishFields>,
    answers?: LinkAnswer[],
  ) => {
    const wish = await puzzle();
    const { id: wishId, revision } = wish;
    const edited = { ...editable(wish), ...change(wish) };
    const links = answers ?? (await everywhere(wishId));
    return owner.mutation(api.owner.wishes.update, { wishId, revision, wish: edited, links });
  };
  const withdrawPuzzle = async () => {
    const { id: wishId, revision } = await puzzle();
    return owner.mutation(api.owner.wishes.withdraw, { wishId, revision });
  };
  const openAs = async (link: Link) => {
    const session = (await context.exchange(link))!;
    return { session, see: async () => (await context.view(link, session))! };
  };
  const steps = { list, puzzle, everywhere, editPuzzle, withdrawPuzzle, openAs };
  return { ...context, ...steps, owner, stranger };
}
