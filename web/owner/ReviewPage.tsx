import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Missing, type OwnList } from "./ListPage.tsx";
import { PastedRow } from "./PastedRow.tsx";
import { explain } from "./refusals.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";

type Batch = NonNullable<FunctionReturnType<typeof api.owner.imports.get>>;
export type BatchRow = Batch["rows"][number];

/** Goes through pasted links. Everything is saved, so it can be left and continued at any time. */
export function ReviewPage() {
  const { listId, batchId } = useParams();
  const list = useQuery(api.owner.lists.get, { listId: listId! });
  const batch = useQuery(api.owner.imports.get, { batchId: batchId! });
  if (list === undefined || batch === undefined) return <Loading />;
  if (list === null || batch?.listId !== list.id) return <Missing />;
  return <Review key={batch.id} list={list} batch={batch} />;
}

function Review({ list, batch }: { list: OwnList; batch: Batch }) {
  const navigate = useNavigate();
  const add = useMutation(api.owner.imports.add);
  const startNext = useMutation(api.owner.imports.startNext);
  const progress = useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const { rows, waiting } = batch;
  const ready = rows.filter(({ status }) => status === "ready");
  const decided = rows.filter(({ status }) => status === "added" || status === "skipped").length;
  const finished = decided === rows.length;

  // What to do next is at the top, and whoever decided about the last row may be far below it.
  const wasFinished = useRef(finished);
  useLayoutEffect(() => {
    if (finished && !wasFinished.current) progress.current?.focus();
    wasFinished.current = finished;
  }, [finished]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setProblem(null);
    try {
      await action();
    } catch (error) {
      setProblem(explain(error));
    }
    setBusy(false);
  }
  const addReady = () =>
    run(async () => {
      await add({ batchId: batch.id, rowIds: ready.map(({ id }) => id) });
      progress.current?.focus();
    });
  const goOn = () =>
    run(async () => {
      const next = await startNext({ batchId: batch.id });
      void navigate(`/lists/${list.id}/paste/${next}`, { replace: true });
    });

  return (
    <Screen
      title={m.review_title()}
      intro={m.review_intro()}
      back={{ to: `/lists/${list.id}`, label: list.title }}
    >
      <div className="mt-6">
        <h2 ref={progress} tabIndex={-1} className="text-xl font-extrabold">
          {finished ? m.review_done() : m.review_progress({ decided, total: rows.length })}
        </h2>
        {waiting > 0 && <p className="mt-1 text-muted">{m.links_waiting({ count: waiting })}</p>}
        <div className="mt-3 flex flex-wrap gap-3">
          {ready.length > 0 && (
            <Button disabled={busy} onClick={() => void addReady()}>
              {m.add_ready({ count: ready.length })}
            </Button>
          )}
          {finished && waiting > 0 && (
            <Button disabled={busy} onClick={() => void goOn()}>
              {m.review_next()}
            </Button>
          )}
          <Link
            to={`/lists/${list.id}`}
            className={buttonStyle(finished && waiting === 0 ? "primary" : "secondary")}
          >
            {finished ? m.back_to_list() : m.review_later()}
          </Link>
        </div>
      </div>
      {problem && <Notice>{problem}</Notice>}
      <ol className="mt-6 grid gap-3">
        {rows.map((row) => (
          <li key={row.id}>
            <PastedRow row={row} batchId={batch.id} list={list} />
          </li>
        ))}
      </ol>
    </Screen>
  );
}
