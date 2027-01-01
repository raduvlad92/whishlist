import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import type { api } from "../../convex/_generated/api.js";
import { withinCap } from "../../shared/caps.ts";
import {
  type Addition,
  additionExcess,
  additionsFor,
  type EditedIdea,
  isMaterial,
  type LinkAnswer,
} from "../../shared/edits.ts";
import type { Selection } from "../../shared/selection.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Switch } from "../ui/Switch.tsx";
import { amountOf } from "../ui/words.ts";
import type { OwnLink } from "./Links.tsx";
import type { OwnWish } from "./ListPage.tsx";
import { Panel } from "./Panel.tsx";
import { pricedOptions, type WishFields } from "./wishForm.ts";

type About = {
  /** As it is saved. Null for a new one. */
  wish: OwnWish | null;
  /** As it is about to be saved. Null as long as something is missing. */
  edited: EditedIdea | null;
  /** Every link that works. */
  links: OwnLink[];
  /** What was approved for the links that show it already. */
  showing: FunctionReturnType<typeof api.owner.shares.forWish>;
  /** What was switched on this page. */
  choices: Record<string, boolean>;
};

const selectionOn = ({ showing }: About, link: OwnLink): Selection | null =>
  showing.find(({ id }) => id === link.id)?.selection ?? null;

/**
 * Whether people with a link see the idea, unless someone says otherwise. A new one appears on links
 * that follow the list. Nobody there should feel asked for more than the highest price, so a
 * contribution only appears if somebody wants it to.
 */
function isShownBefore(about: About, link: OwnLink, kind: WishFields["kind"]): boolean {
  if (about.wish) return selectionOn(about, link) !== null;
  return link.follows && !(link.cap && kind === "contribution");
}

/** Only what was switched on this page. */
export const explicit = ({ choices, links }: About) =>
  links.flatMap(({ id }) => (id in choices ? [{ shareId: id, shown: choices[id]! }] : []));

/** What to tell the server about every link that shows the idea, or that will. */
export function answersFor(about: About): LinkAnswer[] {
  const { wish, edited, links, choices } = about;
  if (!wish || !edited) return [];
  return links.flatMap((link): LinkAnswer[] => {
    const selection = selectionOn(about, link);
    const shown = choices[link.id] ?? selection !== null;
    if (!selection && !shown) return [];
    const added = selection && shown ? missingOn(wish, edited, selection, link.id in choices) : [];
    const fits = (addition: Addition) => !additionExcess(edited, addition, link.cap);
    return [{ shareId: link.id, shown, added: added.filter(fits) }];
  });
}

/**
 * What a link that shows the idea does not show yet: whatever is new. Somebody who switched it off
 * and on again wants to have all of it there.
 */
function missingOn(
  wish: OwnWish,
  edited: EditedIdea,
  selection: Selection,
  isAll: boolean,
): Addition[] {
  if (!isAll) return additionsFor(wish, edited, selection);
  return edited.options.flatMap(({ id, offers }, option): Addition[] => {
    if (!id || !selection.includes(id)) return [{ option, offer: null }];
    return offers.flatMap((offer, index) =>
      offer.id && selection.includes(offer.id) ? [] : [{ option, offer: index }],
    );
  });
}

/**
 * What an edit means for somebody who may have chosen the idea: they read what changed, or find a
 * new idea in its place. Null if neither. It never depends on whether there is such a person.
 */
export function effectOf({ wish, edited, showing }: About): "changed" | "new" | null {
  if (!wish || !edited) return null;
  if ((wish.kind === "contribution") !== (edited.kind === "contribution")) return "new";
  return showing.some(({ selection }) => isMaterial(wish, edited, selection)) ? "changed" : null;
}

/** More links than this are only shown when asked for. */
const FEW = 4;

type Props = About & {
  fields: WishFields;
  onChange: (choices: Record<string, boolean>) => void;
};

/** Who can see the idea, with a switch for each link. */
export function Audience({ fields, onChange, ...about }: Props) {
  const { wish, links, choices } = about;
  const [showsAll, setShowsAll] = useState(links.length <= FEW + 1);
  if (links.length === 0) {
    return (
      <Panel>
        <p className="flex min-h-14 items-center gap-3 px-4 py-2">
          <Icon name="lock" className="size-6 text-muted" />
          {m.only_you()}
        </p>
      </Panel>
    );
  }
  const options = pricedOptions(fields);
  const row = (link: OwnLink) => {
    const { id, label, cap, role } = link;
    const icon = role === "guest" ? "people" : "person";
    const fitting = options.flatMap((option) => withinCap(fields.kind, option, cap) ?? []);
    if (cap && fitting.length === 0) {
      const amount = { amount: amountOf(cap) };
      const isUnpriced = options.every(({ price, offers }) =>
        [price, ...offers.map((offer) => offer.price)].every((one) => one === null),
      );
      return (
        <div key={id} className="flex min-h-14 items-center gap-3 px-4 py-2">
          <Icon name={icon} className="size-6 text-muted" />
          <p className="min-w-0 leading-snug">
            <span className="block font-bold wrap-anywhere">{m.hidden_from({ link: label })}</span>
            <span className="text-sm text-muted">
              {isUnpriced ? m.shown_unpriced(amount) : m.shown_unfit(amount)}
            </span>
          </p>
        </div>
      );
    }
    const isShown = choices[id] ?? isShownBefore(about, link, fields.kind);
    const selection = selectionOn(about, link);
    const isPart =
      !(id in choices) &&
      selection !== null &&
      wish?.options.some(
        (option) =>
          !selection.includes(option.id) || option.offers.some((one) => !selection.includes(one.id)),
      );
    const isLimited =
      cap && (fitting.length < options.length || fitting.some(hasFewerShops(options)));
    const hint = !isShown
      ? undefined
      : isLimited
        ? m.shown_up_to({ amount: amountOf(cap) })
        : isPart
          ? m.shown_part()
          : undefined;
    return (
      <Switch
        key={id}
        icon={icon}
        title={m.visible_to({ link: label })}
        hint={hint}
        checked={isShown}
        onChange={() => onChange({ ...choices, [id]: !isShown })}
      />
    );
  };
  return (
    <Panel>
      {links.slice(0, showsAll ? links.length : FEW).map(row)}
      {!showsAll && (
        <Button look="row" onClick={() => setShowsAll(true)}>
          <Icon name="down" />
          {m.all_links({ count: links.length })}
        </Button>
      )}
    </Panel>
  );
}

type Priced = ReturnType<typeof pricedOptions>[number];
const hasFewerShops = (options: Priced[]) => (left: Priced) =>
  options.some(({ id, offers }) => id === left.id && offers.length > left.offers.length);
