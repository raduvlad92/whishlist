import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button, Words } from "../ui/Button.tsx";
import { Choice } from "../ui/Choice.tsx";
import { Field } from "../ui/Field.tsx";
import type { OwnList, OwnWish } from "./ListPage.tsx";
import type { BatchRow } from "./ReviewPage.tsx";
import { Notice } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { hasNoShops } from "./wishForm.ts";

type Props = { row: BatchRow; list: OwnList; onDone: () => void };

/**
 * Adds a pasted row to an idea that is already on the list. Whether it is the same product or
 * another one is always the organiser's decision, because nobody else can tell.
 */
export function JoinForm({ row, list, onDone }: Props) {
  const join = useMutation(api.owner.imports.join);
  // These name no product, so they have no shops and no alternatives.
  const joinable = list.wishes.filter(({ kind }) => !hasNoShops(kind));
  const suggested = joinable.some(({ id }) => id === row.match?.idea?.id) ? row.match?.idea : null;
  const [wishId, setWishId] = useState<string>(suggested?.id ?? "");
  const [optionId, setOptionId] = useState<string>(suggested?.optionId ?? "");
  const [isSameProduct, setIsSameProduct] = useState(row.url !== "");

  const wish = joinable.find(({ id }) => id === wishId);
  const option = wish?.options.find(({ id }) => id === optionId) ?? wish?.options[0];
  const errors = {
    wish: wish ? undefined : m.join_missing(),
    alternative: isSameProduct ? undefined : alternativeTo(wish, row),
  };
  const { form, submit, showErrors, saving, problem } = useForm(
    !errors.wish && !errors.alternative,
    async () => {
      if (!wish) return;
      await join({
        rowId: row.id,
        wishId: wish.id,
        optionId: isSameProduct && option ? option.id : null,
      });
      onDone();
    },
  );
  const alternativeProblem = showErrors ? errors.alternative : undefined;

  return (
    <form ref={form} onSubmit={submit} noValidate className="mt-3 grid gap-4">
      <Field label={m.join_which()} error={showErrors ? errors.wish : undefined}>
        {(control) => (
          <select
            {...control}
            autoFocus
            value={wishId}
            onChange={(event) => {
              setWishId(event.target.value);
              setOptionId("");
            }}
          >
            <option value="">{m.join_choose()}</option>
            {joinable.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        )}
      </Field>
      <fieldset aria-describedby={alternativeProblem && `${row.id}-error`}>
        <legend className="font-bold">{m.join_how()}</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {row.url && (
            <Choice
              type="radio"
              name={`${row.id}-how`}
              title={m.join_shop()}
              hint={m.join_shop_hint()}
              checked={isSameProduct}
              onChange={() => setIsSameProduct(true)}
            />
          )}
          <Choice
            type="radio"
            name={`${row.id}-how`}
            title={m.join_option()}
            hint={m.join_option_hint()}
            checked={!isSameProduct}
            invalid={alternativeProblem !== undefined}
            onChange={() => setIsSameProduct(false)}
          />
        </div>
        {alternativeProblem && (
          <p id={`${row.id}-error`} className="mt-1 font-medium text-danger">
            {alternativeProblem}
          </p>
        )}
      </fieldset>
      {isSameProduct && wish && wish.options.length > 1 && (
        <Field label={m.join_which_option()}>
          {(control) => (
            <select
              {...control}
              value={option?.id}
              onChange={(event) => setOptionId(event.target.value)}
            >
              {wish.options.map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {problem && <Notice>{problem}</Notice>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={saving}>
          <Words isBusy={saving} busy={m.saving()}>{m.add()}</Words>
        </Button>
        <Button look="secondary" onClick={onDone}>
          {m.cancel()}
        </Button>
      </div>
    </form>
  );
}

/** Why the row cannot become one more option of the idea. */
function alternativeTo(wish: OwnWish | undefined, row: BatchRow): string | undefined {
  if (wish?.kind === "similar" || wish?.kind === "experience") {
    return m.join_not_product({ title: wish.title });
  }
  if (wish?.kind === "exact" && wish.kindLocked) return m.join_locked({ title: wish.title });
  return row.title ? undefined : m.row_unnamed();
}
