import type { FunctionReturnType } from "convex/server";
import { type FormEvent, type RefObject, useId } from "react";
import { useNavigate } from "react-router";
import type { api } from "../../convex/_generated/api.js";
import { optionExcess, withinCap } from "../../shared/caps.ts";
import {
  type Addition,
  additionExcess,
  additionsFor,
  type EditedIdea,
  isMaterial,
  type LinkAnswer,
} from "../../shared/edits.ts";
import { shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { Button, Words } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { amountOf, priceSummary } from "../ui/words.ts";
import { ActionBar, Outdated } from "./FormParts.tsx";
import { audience, hasEnded } from "./Links.tsx";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import { Notice, Screen } from "./Screen.tsx";
import { excessText } from "./WishChoice.tsx";

type ShowingLink = FunctionReturnType<typeof api.owner.shares.forWish>[number];

/** A link that an edit matters to. */
export type ChangedLink = ShowingLink & {
  /** Whether people with this link see something else than they do now. */
  isChanged: boolean;
  /** What it could show as well. */
  additions: Addition[];
};

export function changedLinks(
  links: ShowingLink[],
  wish: OwnWish,
  edited: EditedIdea,
): ChangedLink[] {
  return links
    .filter((link) => !hasEnded(link))
    .map((link) => ({
      ...link,
      isChanged: isMaterial(wish, edited, link.selection),
      additions: additionsFor(wish, edited, link.selection),
    }))
    .filter(
      ({ isChanged, additions, cap }) =>
        isChanged || additions.some((addition) => !additionExcess(edited, addition, cap)),
    );
}

/** What was ticked and unticked. A change is shown and something new is not, until someone says so. */
export type Choices = {
  /** Links that the idea leaves. */
  hidden: string[];
  added: { shareId: string; addition: Addition }[];
};
export const noChoices: Choices = { hidden: [], added: [] };

const isSame = (a: Addition, b: Addition) => a.option === b.option && a.offer === b.offer;

export const answersFrom = (links: ChangedLink[], { hidden, added }: Choices): LinkAnswer[] =>
  links.map(({ id, additions }) => ({
    shareId: id,
    shown: !hidden.includes(id),
    added: additions.filter((addition) =>
      added.some((one) => one.shareId === id && isSame(one.addition, addition)),
    ),
  }));

type Props = {
  list: OwnList;
  /** The idea as it is about to be saved. */
  edited: EditedIdea;
  links: ChangedLink[];
  choices: Choices;
  onChange: (choices: Choices) => void;
  form: RefObject<HTMLFormElement | null>;
  onSubmit: (event: FormEvent) => void;
  saving: boolean;
  problem: string | null;
  conflict: boolean;
  onReload: () => void;
};

/**
 * The question after Save, if people with a link would see something else than they did before. It
 * only depends on the links and never on whether somebody chose the idea.
 */
export function ChangedLinks({ list, edited, links, choices, onChange, ...form }: Props) {
  const navigate = useNavigate();
  const { saving, problem, conflict } = form;
  const isAnyChanged = links.some(({ isChanged }) => isChanged);
  const isAnyNew = links.some(({ additions }) => additions.length > 0);
  const hints = [isAnyChanged && m.changed_links_hint(), isAnyNew && m.new_parts_hint()];
  return (
    <Screen
      key="links"
      title={m.changed_links_title()}
      intro={
        <>
          <span className="block font-bold wrap-anywhere text-ink">{edited.title}</span>
          {hints.filter(Boolean).join(" ")}
        </>
      }
    >
      <form ref={form.form} onSubmit={form.onSubmit} className="mt-6 grid gap-6">
        <ul className="grid gap-4">
          {links.map((link) => (
            <li key={link.id} className="rounded-md bg-surface shadow-sheet">
              <OneLink {...{ list, edited, link, choices, onChange }} />
            </li>
          ))}
        </ul>
        <ActionBar
          isSecondStep
          notice={
            problem ? <Notice>{problem}</Notice> : conflict && <Outdated onReload={form.onReload} />
          }
        >
          <Button type="submit" disabled={saving}>
            <Words isBusy={saving} busy={m.saving()}>{conflict ? m.save_anyway() : m.save()}</Words>
          </Button>
          <Button look="secondary" disabled={saving} onClick={() => void navigate(-1)}>
            {m.back_to_choices()}
          </Button>
        </ActionBar>
      </form>
    </Screen>
  );
}

type OneLinkProps = Pick<Props, "list" | "edited" | "choices" | "onChange"> & { link: ChangedLink };

function OneLink({ list, edited, link, choices, onChange }: OneLinkProps) {
  const nameId = useId();
  const { id, label, role, isChanged, additions } = link;
  const { hidden, added } = choices;
  const isShown = !hidden.includes(id);
  const hint = [audience(role, list), isShown && stateAfter(edited, link)];
  const about = hint.filter(Boolean).join(" · ");
  const toggle = (addition: Addition, isAdded: boolean) => {
    const others = added.filter((one) => one.shareId !== id || !isSame(one.addition, addition));
    onChange({ hidden, added: isAdded ? [...others, { shareId: id, addition }] : others });
  };
  return (
    <>
      {isChanged ? (
        <Choice
          type="checkbox"
          isFlat
          title={label}
          hint={about}
          checked={isShown}
          onChange={() =>
            onChange({
              hidden: isShown ? [...hidden, id] : hidden.filter((one) => one !== id),
              added,
            })
          }
        />
      ) : (
        <div className="px-3 pt-3 wrap-anywhere">
          <p className="font-bold">{label}</p>
          <p className="text-muted">{about}</p>
        </div>
      )}
      {isShown && additions.length > 0 && (
        <div role="group" aria-labelledby={nameId} className={`pb-1.5 ${isChanged ? "pl-8" : ""}`}>
          <p id={nameId} className="sr-only">
            {label}
          </p>
          {additions.map((addition) => {
            const excess = additionExcess(edited, addition, link.cap);
            const { title, details } = describe(edited, addition);
            const isAdded =
              !excess && added.some((one) => one.shareId === id && isSame(one.addition, addition));
            const reason = excess && excessText(excess, link.cap!);
            return (
              <Choice
                key={`${addition.option} ${addition.offer}`}
                type="checkbox"
                isFlat
                title={title}
                hint={[...details, reason].filter(Boolean).join(" · ")}
                checked={isAdded}
                disabled={excess !== null}
                onChange={() => toggle(addition, !isAdded)}
              />
            );
          })}
        </div>
      )}
    </>
  );
}

/** What a link shows of the old options after the edit, if that is not what the organiser expects. */
function stateAfter({ kind, options }: EditedIdea, { cap, selection }: ShowingLink): string | null {
  const left = options.filter(({ id }) => id !== null && selection.includes(id));
  if (left.length === 0) return m.shows_nothing_left();
  if (!cap || left.some((option) => withinCap(kind, option, cap))) return null;
  const amount = amountOf(cap);
  const isUnpriced = left.every((option) => optionExcess(kind, option, cap) === "unpriced");
  return isUnpriced ? m.shown_unpriced({ amount }) : m.shown_unfit({ amount });
}

function describe({ kind, options }: EditedIdea, { option: index, offer: place }: Addition) {
  const option = options[index]!;
  if (place === null) {
    return { title: option.label, details: [m.new_option(), priceSummary(kind, [option])] };
  }
  const offer = option.offers[place]!;
  const price = offer.price ?? option.price;
  return {
    title: [kind === "any_one" && option.label, shopHost(offer.url)].filter(Boolean).join(" · "),
    details: [kind === "experience" ? m.new_website() : m.new_shop(), price && amountOf(price)],
  };
}
