import { useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api.js";
import { isPasted } from "../../shared/paste.ts";
import { parseShopLink } from "../../shared/shopLink.ts";
import { productPage } from "../../shared/shops.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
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
  /** For a shop that can't be asked. Its link may still say something. */
  miss: (key: string, link: string) => void = () => {},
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
    if (!productPage(link)) {
      tell({ problem: "unknown" });
      return miss(key, link);
    }
    tell(null);
    const answer = await look({ link }).catch((): Look => ({ problem: "unreadable" }));
    if (latest.current[key] !== link) return;
    tell(answer);
    if (answer.problem !== null) return miss(key, link);
    fill(key, link, answer.product);
    source.current = { link, place: 0, count: answer.more };
    if (answer.picture) picture.suggest(answer.picture);
  }

  return {
    /** For the part of the form that shows a row. */
    rowFor: (key: string) => ({
      page: pages[key],
      isLooking: (url: string) =>
        pages[key]?.answer === null && pages[key].link === parseShopLink(url),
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

type ShopPageProps = {
  url: string;
  row: RowPage;
  /** What to say as long as there are no news. */
  otherwise?: string | false;
  /** Whether the page could still say something that nobody has written down. */
  isLacking: boolean;
  /** What else can be done with the link. */
  children?: ReactNode;
};

/** Below the link: what came of looking at its page, and a way to do that if it makes sense. */
export function ShopPage({ url, row, otherwise, isLacking, children }: ShopPageProps) {
  const link = parseShopLink(url);
  const answer = link && row.page?.link === link ? row.page.answer : undefined;
  const isLooking = answer === null;
  /** The button must not go away below the finger, or while it has the focus. */
  const [wasAsked, setWasAsked] = useState(false);
  const isUseful = wasAsked || (isLacking && !isLooking && answer?.problem !== null);
  return (
    <div className="flex flex-wrap items-center gap-x-4 text-sm empty:hidden">
      <p role="status" className="flex items-start gap-1.5 text-muted not-empty:py-2">
        {answer?.problem === null && (
          <Icon name="check" className="size-5 text-accent motion-safe:animate-pop" />
        )}
        {isLooking ? m.row_fetching() : answer ? newsOf(answer) : otherwise}
      </p>
      {isUseful && link && productPage(link) && (
        <Button
          look="quiet"
          className="-ml-2"
          busy={isLooking}
          onClick={() => {
            setWasAsked(true);
            row.open(url);
          }}
        >
          {m.fill_from_shop()}
        </Button>
      )}
      {children}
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
