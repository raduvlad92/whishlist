import { useConvex } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { useWho } from "./auth.tsx";
import { today } from "./dates.ts";
import { DeleteAccount } from "./DeleteAccount.tsx";
import { download } from "./download.ts";
import { explain } from "./refusals.ts";
import { Notice, Screen } from "./Screen.tsx";

/** What belongs to the organiser and to none of their lists. */
export function AccountPage() {
  const name = useWho();
  return (
    <Screen
      title={m.account_title()}
      intro={name && <span className="wrap-anywhere">{m.signed_in_as({ name })}</span>}
      back={{ to: "/lists", label: m.my_lists() }}
    >
      <YourData />
      <DeleteAccount />
    </Screen>
  );
}

function YourData() {
  const convex = useConvex();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  /** One list after the other, because all of them together can be too much for one answer. */
  async function collect() {
    const { listIds, privateIdeas, ...rest } = await convex.query(api.owner.data.overview);
    const lists = [];
    for (const listId of listIds) {
      const list = await convex.query(api.owner.data.list, { listId });
      if (list) lists.push(list);
    }
    const savedAt = new Date().toISOString();
    return { about: m.data_about(), savedAt, ...rest, lists, privateIdeas };
  }

  async function save() {
    setBusy(true);
    setSaved("");
    setProblem(null);
    try {
      const text = JSON.stringify(await collect(), null, 2);
      const name = `wishlist-${today()}.json`;
      download(new Blob([text], { type: "application/json" }), name);
      setSaved(m.data_saved({ name }));
    } catch (error) {
      setProblem(explain(error));
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="data" className="mt-6 rounded-md bg-surface p-5 shadow-sheet">
      <h2 id="data" className="text-xl font-extrabold">
        {m.data_title()}
      </h2>
      <p className="mt-1">{m.data_body()}</p>
      <Button look="secondary" className="mt-4" busy={busy} onClick={() => void save()}>
        {busy ? m.data_preparing() : m.data_download()}
      </Button>
      <p role="status" className="font-medium wrap-anywhere not-empty:mt-3">
        {saved}
      </p>
      {problem && <Notice>{problem}</Notice>}
    </section>
  );
}
