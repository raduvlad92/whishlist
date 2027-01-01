import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Ask, useQuestion } from "../ui/Question.tsx";
import type { OwnList } from "./ListPage.tsx";
import { explain } from "./refusals.ts";
import { Notice } from "./Screen.tsx";

/** Ends a list, after saying what that means. The words never depend on what guests did. */
export function CloseList({ list, look }: { list: OwnList; look: "secondary" | "row" }) {
  const closeList = useMutation(api.owner.lists.close);
  const { asking, opener, ask, close } = useQuestion();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function confirm(archive: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      // The page for a closed list takes over from here.
      await closeList({ listId: list.id, archive });
    } catch (error) {
      setProblem(explain(error));
      setBusy(false);
      close();
    }
  }

  return (
    <>
      {asking ? (
        <Ask
          question={m.close_question()}
          consequence={
            list.state === "draft" ? m.close_consequence_draft() : m.close_consequence_shared()
          }
          onCancel={close}
        >
          <Button disabled={busy} onClick={() => void confirm(false)}>
            {m.close_yes()}
          </Button>
          <Button look="secondary" disabled={busy} onClick={() => void confirm(true)}>
            {m.close_and_archive()}
          </Button>
          <Button look="secondary" disabled={busy} onClick={close}>
            {m.keep_open()}
          </Button>
        </Ask>
      ) : (
        <Button ref={opener} look={look} onClick={ask}>
          <Icon name="lock" />
          {m.close_list()}
        </Button>
      )}
      {problem && <Notice>{problem}</Notice>}
    </>
  );
}
