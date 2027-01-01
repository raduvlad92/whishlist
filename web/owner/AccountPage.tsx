import { useConvex } from "convex/react";
import { useState } from "react";
import { m } from "../paraglide/messages.js";
import { Button, Words } from "../ui/Button.tsx";
import { useToken, useWho } from "./auth.tsx";
import { collect } from "./collect.ts";
import { today } from "./dates.ts";
import { DeleteAccount } from "./DeleteAccount.tsx";
import { download } from "./download.ts";
import { explain } from "./refusals.ts";
import { Notice, Screen } from "./Screen.tsx";
import { ShopButton } from "./ShopButton.tsx";

/** What belongs to the organiser and to none of their lists. */
export function AccountPage() {
  const name = useWho();
  return (
    <Screen
      title={m.account_title()}
      intro={name && <span className="wrap-anywhere">{m.signed_in_as({ name })}</span>}
      back={{ to: "/lists", label: m.my_lists() }}
    >
      <ShopButton />
      <YourData />
      <DeleteAccount />
    </Screen>
  );
}

function YourData() {
  const convex = useConvex();
  const getToken = useToken();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setSaved("");
    setProblem(null);
    try {
      const { file, type, missing } = await collect(convex, getToken);
      const name = `wishlist-${today()}.${type}`;
      download(file, name);
      setSaved(m.data_saved({ name }));
      if (missing > 0) setProblem(m.data_incomplete({ count: missing }));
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
        <Words isBusy={busy} busy={m.data_preparing()}>{m.data_download()}</Words>
      </Button>
      <p role="status" className="font-medium wrap-anywhere not-empty:mt-3">
        {saved}
      </p>
      {problem && <Notice>{problem}</Notice>}
    </section>
  );
}
