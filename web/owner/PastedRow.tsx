import { useMutation } from "convex/react";
import { useId, useRef, useState } from "react";
import { api } from "../../convex/_generated/api.js";
import type { Id } from "../../convex/_generated/dataModel";
import { amountText, parseAmount } from "../../shared/money.ts";
import { parseShopLink, shopHost } from "../../shared/shopLink.ts";
import { m } from "../paraglide/messages.js";
import { regionalLocale } from "../ui/language.ts";
import { AmountField } from "../ui/AmountField.tsx";
import { Button, buttonStyle, Words } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { ShopLink } from "../ui/Shops.tsx";
import { amountOf, seenText } from "../ui/words.ts";
import { JoinForm } from "./JoinForm.tsx";
import type { OwnList } from "./ListPage.tsx";
import { OwnPicture } from "./OwnPicture.tsx";
import { explain } from "./refusals.ts";
import type { BatchRow } from "./ReviewPage.tsx";
import { Notice } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { priceNews } from "./useShopPages.tsx";

type Props = { row: BatchRow; batchId: Id<"batches">; list: OwnList };

/** One pasted entry, what is still open about it, and the ways to settle that. */
export function PastedRow({ row, batchId, list }: Props) {
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [form, setForm] = useState<"edit" | "join" | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const add = useMutation(api.owner.imports.add);
  const accept = useMutation(api.owner.imports.accept);
  const skip = useMutation(api.owner.imports.skip);
  const lookAgain = useMutation(api.owner.imports.lookAgain);

  const { id: rowId, status } = row;
  const link = parseShopLink(row.url);
  const name = row.title || (link ? shopHost(link) : row.text);

  /** The button that was pressed is usually gone afterwards, so focus moves to the row's name. */
  const closeForm = () => {
    setForm(null);
    heading.current?.focus();
  };
  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(explain(error));
    }
    setBusy(false);
    heading.current?.focus();
  }

  const isDecided = status === "added" || status === "skipped";
  const note = noteFor(row);
  const shopNote = shopNoteFor(row);
  const canLookAgain = row.shopProblem === "unreadable" || row.shopProblem === "limit";
  const canJoin = status === "ready" || status === "unnamed" || status === "duplicate";
  return (
    <article
      aria-labelledby={headingId}
      className={`rounded-md p-4 ${isDecided ? "border border-line" : "bg-surface shadow-sheet"}`}
    >
      <h3
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="text-lg font-extrabold wrap-anywhere"
      >
        <span className="text-muted">{row.position}.</span> {name}
      </h3>
      {isDecided ? (
        <div className="flex flex-wrap items-center gap-x-2">
          <p className="text-muted">{note}</p>
          {status === "skipped" && (
            <Button
              look="quiet"
              disabled={busy}
              aria-label={m.take_back({ name })}
              onClick={() => void run(() => skip({ rowId, skipped: false }))}
            >
              {m.undo_skip()}
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-2">
            {link && (
              <ShopLink
                href={link}
                className={buttonStyle(
                  "quiet",
                  "-ml-2 gap-1 text-left font-semibold underline wrap-anywhere",
                )}
              >
                {m.view_shop({ shop: shopHost(link) })}
              </ShopLink>
            )}
            {row.price && (
              <span className="text-muted">
                {amountOf(row.price)}
                {row.seenAt && ` · ${seenText(row.seenAt)}`}
              </span>
            )}
          </div>
          {(row.picture || row.note) && (
            <div className="my-2 flex items-start gap-3">
              {row.picture && (
                <OwnPicture picture={row.picture} size="small" alt={m.picture_of({ title: name })} />
              )}
              {row.note && <p className="line-clamp-3 min-w-0 wrap-anywhere">{row.note}</p>}
            </div>
          )}
          {status === "bad_link" && row.title && <p className="wrap-anywhere">{row.url}</p>}
          {note && <p className="font-medium">{note}</p>}
          {shopNote && (
            <div className="flex flex-wrap items-center gap-x-2">
              <p className="text-muted">{shopNote}</p>
              {canLookAgain && (
                <Button
                  look="quiet"
                  className="-ml-2"
                  disabled={busy}
                  aria-label={m.look_again({ name })}
                  onClick={() => void run(() => lookAgain({ rowId }))}
                >
                  {m.try_again()}
                </Button>
              )}
            </div>
          )}
          {form === "edit" && <EditForm row={row} list={list} onDone={closeForm} />}
          {form === "join" && <JoinForm row={row} list={list} onDone={closeForm} />}
          {form === null && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {status === "ready" && (
                <Button
                  disabled={busy}
                  aria-label={m.add_row({ name })}
                  onClick={() => void run(() => add({ batchId, rowIds: [rowId] }))}
                >
                  {m.add()}
                </Button>
              )}
              {(status === "duplicate" || status === "no_link") && (
                <Button
                  look="secondary"
                  disabled={busy}
                  onClick={() => void run(() => accept({ rowId }))}
                >
                  {status === "no_link" ? m.keep_without_link() : m.keep_both()}
                </Button>
              )}
              <Button
                look={status === "unnamed" || status === "bad_link" ? "primary" : "quiet"}
                disabled={busy}
                aria-label={m.edit_idea({ title: name })}
                onClick={() => setForm("edit")}
              >
                {m.edit()}
              </Button>
              {list.wishes.length > 0 && canJoin && (
                <Button look="quiet" disabled={busy} onClick={() => setForm("join")}>
                  {m.join_idea()}
                </Button>
              )}
              <Button
                look="plain"
                disabled={busy}
                aria-label={m.skip_row({ name })}
                onClick={() => void run(() => skip({ rowId, skipped: true }))}
              >
                {m.skip()}
              </Button>
            </div>
          )}
        </>
      )}
      {problem && <Notice>{problem}</Notice>}
    </article>
  );
}

function shopNoteFor({ shopProblem, price }: BatchRow): string | null {
  switch (shopProblem) {
    case "unreadable":
      return m.shop_unreadable();
    case "limit":
      return m.shop_limit();
    case "several_prices":
    case "no_price":
      return priceNews(price !== null, shopProblem === "several_prices");
    case null:
      return null;
  }
}

function noteFor({ status, match }: BatchRow): string | null {
  switch (status) {
    case "added":
      return m.row_added();
    case "skipped":
      return m.row_skipped();
    case "bad_link":
      return m.row_bad_link();
    case "no_link":
      return m.row_no_link();
    case "fetching":
      return m.row_fetching();
    case "unnamed":
      return m.row_unnamed();
    case "ready":
      return null;
    case "duplicate": {
      if (!match) return null;
      const { sameLink, idea, row } = match;
      if (idea) {
        const { title } = idea;
        return sameLink ? m.same_link_as_idea({ title }) : m.same_name_as_idea({ title });
      }
      return sameLink ? m.same_link_as_row({ number: row }) : m.same_name_as_row({ number: row });
    }
  }
}

type FormProps = { row: BatchRow; list: OwnList; onDone: () => void };

function EditForm({ row, list, onDone }: FormProps) {
  const edit = useMutation(api.owner.imports.edit);
  // What nobody has touched follows the row, because the shop's answer may come in the meantime.
  type Typed = { title: string; url: string; note: string; amount: string };
  const [typed, setTyped] = useState<Partial<Typed>>({});
  const { title, url, note, amount }: Typed = {
    title: row.title,
    url: row.url,
    note: row.note ?? "",
    amount: row.price ? amountText(row.price, regionalLocale()) : "",
    ...typed,
  };
  const currency = row.price?.currency ?? list.currency;
  const amountMinor = parseAmount(amount);
  const errors = {
    title: title.trim() ? undefined : m.idea_title_missing(),
    url: !url.trim() || parseShopLink(url) ? undefined : m.shop_link_unclear(),
    amount: !amount.trim() || amountMinor ? undefined : m.amount_unclear(),
  };
  const valid = !errors.title && !errors.url && !errors.amount;
  const { form, submit, showErrors, saving, problem } = useForm(valid, async () => {
    const price = amountMinor ? { amountMinor, currency } : null;
    await edit({ rowId: row.id, row: { title, url, price, note } });
    onDone();
  });
  return (
    <form ref={form} onSubmit={submit} noValidate className="mt-3 grid gap-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <Field label={m.idea_title()} error={showErrors ? errors.title : undefined}>
          {(control) => (
            <input
              {...control}
              autoFocus
              value={title}
              maxLength={120}
              autoComplete="off"
              onChange={(event) => setTyped({ ...typed, title: event.target.value })}
            />
          )}
        </Field>
        <AmountField
          label={m.price_in({ currency })}
          error={showErrors ? errors.amount : undefined}
          value={amount}
          onChange={(amount) => setTyped({ ...typed, amount })}
        />
      </div>
      <Field label={m.shop_link_optional()} error={showErrors ? errors.url : undefined}>
        {(control) => (
          <input
            {...control}
            type="url"
            value={url}
            autoComplete="off"
            onChange={(event) => setTyped({ ...typed, url: event.target.value })}
          />
        )}
      </Field>
      <Field label={m.note()} example={m.note_hint()}>
        {(control) => (
          <textarea
            {...control}
            rows={3}
            maxLength={1000}
            value={note}
            onChange={(event) => setTyped({ ...typed, note: event.target.value })}
          />
        )}
      </Field>
      {problem && <Notice>{problem}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          <Words isBusy={saving} busy={m.saving()}>{m.save()}</Words>
        </Button>
        <Button look="secondary" onClick={onDone}>
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
}
