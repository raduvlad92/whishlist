import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api.js";
import { isPasted } from "../../shared/paste.ts";
import { parseShopLink } from "../../shared/shopLink.ts";
import { productPage } from "../../shared/shops.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Explained } from "./refusals.ts";
import type { PictureChoice } from "./usePicture.ts";

type Look = FunctionReturnType<typeof api.owner.shopPages.look>;
type Found = Extract<Look, { problem: null }>;
type State = { link: string; answer: Look | null };

/**
 * Looks at the shop's page behind a link in a form, so that nobody has to copy what it says. What
 * was typed already always stays. A form can have several links, each in a row with a key.
 */
export function useShopPages(
  picture: PictureChoice,
  /** Puts what the page says where nothing is yet. */
  fill: (key: string, link: string, product: Found["product"]) => void,
) {
  const look = useAction(api.owner.shopPages.look);
  const fetchPicture = useAction(api.owner.shopPages.picture);
  const [pages, setPages] = useState<Record<string, State>>({});
  /** The link that each row had when it was last looked at. */
  const latest = useRef<Record<string, string>>({});
  const source = useRef<{ link: string; place: number; count: number } | null>(null);
  // Whoever leaves the form does not want to hear about it any more.
  useEffect(() => () => void (latest.current = {}), []);

  async function open(key: string, text: string) {
    const link = parseShopLink(text);
    if (!link) return;
    latest.current[key] = link;
    const tell = (answer: Look | null) =>
      setPages((all) => ({ ...all, [key]: { link, answer } }));
    if (!productPage(link)) return tell({ problem: "unknown" });
    tell(null);
    const answer = await look({ link }).catch((): Look => ({ problem: "unreadable" }));
    if (latest.current[key] !== link) return;
    tell(answer);
    if (answer.problem !== null) return;
    fill(key, link, answer.product);
    source.current = { link, place: 0, count: answer.more };
    if (answer.picture) picture.suggest(answer.picture);
  }

  return {
    /** For the part of the form that shows a row. */
    rowFor: (key: string) => ({
      page: pages[key],
      open: (text: string) => void open(key, text),
      /** Call this with every change. Whoever types a link is done when they leave the field. */
      typed: (text: string, before: string) => {
        if (isPasted(text, before)) void open(key, text);
      },
      left: (text: string, saved: string | undefined) => {
        const link = parseShopLink(text);
        if (link && link !== saved && link !== latest.current[key]) void open(key, text);
      },
    }),
    /** Goes through the pictures of the page that was looked at last. Missing if there is only one. */
    another:
      source.current && source.current.count > 1
        ? () => {
            const from = source.current!;
            from.place = (from.place + 1) % from.count;
            const { link, place } = from;
            picture.follow(async () => {
              const found = await fetchPicture({ link, place }).catch(() => null);
              if (!found) throw new Explained(m.picture_failed());
              return found;
            });
          }
        : undefined,
  };
}

export type RowPage = ReturnType<ReturnType<typeof useShopPages>["rowFor"]>;

/** Below the link: what came of looking at its page, and a way to do that. */
type ShopPageProps = {
  url: string;
  row: RowPage;
  /** What else can be done with the link. */
  children?: ReactNode;
};

export function ShopPage({ url, row: { page, open }, children }: ShopPageProps) {
  const link = parseShopLink(url);
  const current = link && page?.link === link ? page : null;
  const isLooking = current?.answer === null;
  return (
    <div className="mt-1">
      <p role="status" className="text-muted not-empty:py-1">
        {current && (current.answer ? newsOf(current.answer) : m.row_fetching())}
      </p>
      <div className="-mx-2 flex flex-wrap justify-between gap-x-4">
        {link && productPage(link) && (
          <Button look="quiet" busy={isLooking} onClick={() => open(url)}>
            {m.fill_from_shop()}
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}

function newsOf(answer: Look): string {
  if (answer.problem !== null) return problems[answer.problem]();
  const { price, hasSeveralPrices } = answer.product;
  const more = priceNews(price !== null, hasSeveralPrices);
  return more ? `${m.filled_from_shop()} ${more}` : m.filled_from_shop();
}

/** What a shop's page does not say clearly about the price. */
export function priceNews(hasPrice: boolean, hasSeveral: boolean): string | null {
  if (hasSeveral) return hasPrice ? m.shop_lowest_price() : m.shop_several_prices();
  return hasPrice ? null : m.shop_no_price();
}

const problems = {
  unknown: m.shop_unknown,
  unreadable: m.shop_unreadable,
  limit: m.shop_limit,
};
