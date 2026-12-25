import { type PointerEvent, useEffect, useRef, useState } from "react";
import { moveBefore } from "../../shared/order.ts";

/** How close to the edge of the window the page starts to scroll, and how fast, in pixels per ms. */
const EDGE = 80;
const SPEED = 0.7;
/** After a longer pause than this, the page would jump instead of scroll. */
const LONGEST_FRAME = 100;

type Drag = { id: string; ids: string[] };

/**
 * Dragging rows of a list up and down by a handle, with a mouse, a pen or a finger. The rows stay
 * where they are in the document until the drop, because moving the handle would end the drag.
 * Place them by their position in `ids` instead.
 */
export function useDrag(saved: string[], onDrop: (id: string, before: string | null) => void) {
  const rows = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<Drag | null>(null);
  const cancel = useRef<() => void>(undefined);
  useEffect(() => () => cancel.current?.(), []);

  function start(id: string, event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || cancel.current) return;
    // Otherwise a mouse would select text along the way.
    event.preventDefault();
    const handle = event.currentTarget;
    const { pointerId } = event;
    let pointer = event.clientY;
    let ids = saved;
    handle.setPointerCapture(pointerId);
    setDrag({ id, ids });

    const middle = (other: string) => {
      const { top, height } = rows.current.get(other)!.getBoundingClientRect();
      return top + height / 2;
    };
    // Once per frame and not per movement, because the page can scroll under a resting finger.
    let last: number | undefined;
    let frame = requestAnimationFrame(function step(now) {
      // By time, because screens draw anything from a few to 120 frames per second.
      const distance = SPEED * Math.min(now - (last ?? now), LONGEST_FRAME);
      last = now;
      if (pointer < EDGE) scrollBy(0, -distance);
      if (pointer > innerHeight - EDGE) scrollBy(0, distance);
      const others = ids.filter((other) => other !== id && rows.current.has(other));
      const next = others.find((other) => middle(other) > pointer) ?? null;
      const moved = moveBefore([...others, id], id, next);
      if (moved.some((other, index) => other !== ids[index])) {
        ids = moved;
        setDrag({ id, ids });
      }
      frame = requestAnimationFrame(step);
    });

    const events = new AbortController();
    const end = () => {
      cancelAnimationFrame(frame);
      events.abort();
      cancel.current = undefined;
      setDrag(null);
    };
    cancel.current = end;
    const listen = <Name extends "pointermove" | "pointerup" | "pointercancel">(
      name: Name,
      listener: (event: globalThis.PointerEvent) => void,
    ) => handle.addEventListener(name, listener, { signal: events.signal });
    listen("pointermove", ({ clientY }) => (pointer = clientY));
    listen("pointercancel", end);
    listen("pointerup", () => {
      end();
      if (ids.some((other, index) => other !== saved[index])) {
        onDrop(id, ids[ids.indexOf(id) + 1] ?? null);
      }
    });
  }

  return {
    dragged: drag?.id,
    ids: drag?.ids ?? saved,
    start,
    row: (id: string) => (element: HTMLElement | null) => {
      if (element) rows.current.set(id, element);
      else rows.current.delete(id);
    },
  };
}
