import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { readPaste } from "../../shared/paste.ts";
import { LIMITS, pastedText } from "../../shared/wishes.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Missing, type OwnList } from "./ListPage.tsx";
import { Loading, Notice, Screen } from "./Screen.tsx";
import { useForm } from "./useForm.ts";
import { forgetView } from "./views.ts";

/** Takes any text with links in it. What is in there gets checked on the next screen. */
export function PastePage() {
  const { listId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  if (list === undefined) return <Loading />;
  return list ? <PasteForm list={list} /> : <Missing />;
}

function PasteForm({ list }: { list: OwnList }) {
  const navigate = useNavigate();
  const start = useMutation(api.owner.imports.start);
  const [draftKey] = useState(() => crypto.randomUUID());
  const [text, setText] = useState("");
  const found = readPaste(text);
  const links = found.filter(({ url }) => url).length;
  const surplus = found.length - LIMITS.rowsPerBatch;

  const isTooLong = !pastedText.safeParse(text).success;
  const error = isTooLong ? m.paste_too_long() : found.length === 0 ? m.paste_missing() : undefined;
  const { form, submit, showErrors, saving, problem } = useForm(!error, async () => {
    const batchId = await start({ listId: list.id, draftKey, text });
    forgetView(list.id);
    // Going back from there should not lead to a form that was already sent.
    void navigate(`/lists/${list.id}/paste/${batchId}`, { replace: true });
  });

  return (
    <Screen title={m.paste_title()} intro={m.paste_intro()} back={{ to: `/lists/${list.id}`, label: list.title }}>
      <form ref={form} onSubmit={submit} noValidate className="mt-6 grid gap-5">
        <Field
          label={m.paste_field()}
          hint={m.paste_hint({ count: LIMITS.rowsPerBatch })}
          error={showErrors || isTooLong ? error : undefined}
        >
          {(control) => (
            <textarea
              {...control}
              rows={8}
              value={text}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setText(event.target.value)}
            />
          )}
        </Field>
        {!error && (
          <p>
            {m.links_found({ count: links })}
            {surplus > 0 && ` ${m.links_surplus({ count: surplus })}`}
          </p>
        )}
        {problem && <Notice>{problem}</Notice>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={saving}>
            {saving ? m.saving() : m.check_links()}
          </Button>
          <Link to={`/lists/${list.id}`} className={buttonStyle("secondary")}>
            {m.cancel()}
          </Link>
        </div>
      </form>
    </Screen>
  );
}
