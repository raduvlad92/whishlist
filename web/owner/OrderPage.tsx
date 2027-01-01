import { useMutation } from "convex/react";
import { type MouseEvent, useLayoutEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { api } from "../../convex/_generated/api.js";
import { moveBefore } from "../../shared/order.ts";
import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Missing, type OwnList, type OwnWish } from "./ListPage.tsx";
import { useReadList } from "./reading.ts";
import { explain } from "./refusals.ts";
import { Loading, Notice, Screen } from "./Screen.tsx";
import { Thumb } from "./Thumb.tsx";
import { useDrag } from "./useDrag.ts";

/** Puts the ideas on a list in order. Every move is saved right away. */
export function OrderPage() {
  const { listId } = useParams();
  const list = useReadList(listId!);
  if (list === undefined) return <Loading />;
  return list ? <Order list={list} /> : <Missing />;
}

function Order({ list }: { list: OwnList }) {
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const move = useMutation(api.owner.wishes.move).withOptimisticUpdate(
    (store, { wishId, before }) => {
      const query = { listId: list.id };
      const current = store.getQuery(api.owner.lists.get, query);
      if (!current) return;
      const find = (id: string | null) => current.wishes.find((wish) => wish.id === id) ?? null;
      const wish = find(wishId);
      if (!wish) return;
      const wishes = moveBefore(current.wishes, wish, find(before));
      store.setQuery(api.owner.lists.get, query, { ...current, wishes });
    },
  );

  const hasPictures = list.wishes.some(({ picture }) => picture !== null);
  const saved = list.wishes.map(({ id }): string => id);
  async function place(wishId: string, before: string | null) {
    const position = moveBefore(saved, wishId, before).indexOf(wishId) + 1;
    const { title } = list.wishes.find(({ id }) => id === wishId)!;
    setProblem(null);
    try {
      await move({ wishId, before });
      // The row moved at once, but only now is it saved.
      setStatus(m.moved({ title, position, total: saved.length }));
    } catch (error) {
      setProblem(explain(error));
    }
  }
  const { ids, dragged, start, row } = useDrag(saved, (id, before) => void place(id, before));

  // Some browsers take focus away from a button when its row moves.
  const pressed = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    pressed.current?.focus();
    pressed.current = null;
  }, [list.wishes]);

  const arrow = (wish: OwnWish, index: number, step: -1 | 1) => {
    const isLast = !saved[index + step];
    return (
      <button
        type="button"
        aria-label={(step < 0 ? m.move_up : m.move_down)({ title: wish.title })}
        // Not disabled, because that would drop the focus of whoever got it there.
        aria-disabled={isLast}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-accent hover:bg-tint aria-disabled:cursor-not-allowed aria-disabled:opacity-30"
        onClick={(event: MouseEvent<HTMLElement>) => {
          if (isLast) return;
          pressed.current = event.currentTarget;
          const before = step < 0 ? saved[index - 1] : saved[index + 2];
          void place(wish.id, before ?? null);
        }}
      >
        <Icon name={step < 0 ? "up" : "down"} className="size-6" />
      </button>
    );
  };

  return (
    <Screen
      title={m.change_order()}
      intro={m.order_intro()}
      back={{ to: `/lists/${list.id}`, label: list.title }}
    >
      <p role="status" className="sr-only">
        {status}
      </p>
      {problem && <Notice>{problem}</Notice>}
      <ol className="mt-6 grid gap-2">
        {list.wishes.map((wish, index) => (
          <li
            key={wish.id}
            ref={row(wish.id)}
            style={{ order: ids.indexOf(wish.id) }}
            className={`flex items-center rounded-md bg-surface pr-1 shadow-sheet ${
              dragged === wish.id ? "ring-2 ring-accent" : ""
            }`}
          >
            {/* Only for pointers. The arrows do the same for everyone. */}
            <span
              aria-hidden
              className="flex h-11 w-10 shrink-0 cursor-grab touch-none items-center justify-center text-muted active:cursor-grabbing"
              onPointerDown={(event) => start(wish.id, event)}
            >
              <svg viewBox="0 0 24 24" className="size-6 fill-current">
                {[7, 12, 17].flatMap((y) =>
                  [9, 15].map((x) => <circle key={`${x} ${y}`} cx={x} cy={y} r="1.5" />),
                )}
              </svg>
            </span>
            {hasPictures && <Thumb idea={wish} className="my-1.5 mr-3 size-10" />}
            <span className="min-w-0 flex-1 py-2 font-bold wrap-anywhere">{wish.title}</span>
            {arrow(wish, index, -1)}
            {arrow(wish, index, 1)}
          </li>
        ))}
      </ol>
      <Link to={`/lists/${list.id}`} className={buttonStyle("primary", "mt-6")}>
        {m.done()}
      </Link>
    </Screen>
  );
}
