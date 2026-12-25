import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { useNavigationType } from "react-router";
import { m } from "../paraglide/messages.js";

type Props = { title: string; intro?: ReactNode; children?: ReactNode };

/** Browsers take care of focus for the first screen themselves. */
let isFirstScreen = true;

/** One screen of the organiser app. Moving to it also moves focus, as loading a page would. */
export function Screen({ title, intro, children }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const wentBack = useNavigationType() === "POP";
  useEffect(() => {
    document.title = `${title} · ${m.app_name()}`;
  }, [title]);
  // Before the screen is painted. Any later, and it could take focus away from a field that
  // someone has already started typing in.
  useLayoutEffect(() => {
    // Going back should return to the same scroll position.
    if (!isFirstScreen) heading.current?.focus({ preventScroll: wentBack });
    isFirstScreen = false;
    // Only when the screen appears.
  }, []);

  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-bold text-balance">
        {title}
      </h1>
      {intro && <p className="mt-2 text-lg text-muted">{intro}</p>}
      {children}
    </main>
  );
}

export function Loading() {
  return <p className="mx-auto max-w-2xl px-4 py-8 text-muted">{m.loading_page()}</p>;
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="mt-6 rounded-xl border border-danger bg-surface p-4">
      {children}
    </div>
  );
}
