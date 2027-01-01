import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { Link, useLocation, useNavigationType } from "react-router";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { EmptyCards } from "../ui/Skeleton.tsx";
import { titleSize } from "../ui/words.ts";

/** Browsers take care of focus for the first screen themselves. */
let isFirstScreen = true;

const NOTHING = {};

/**
 * What the page before this one said about its last step, such as what was saved. After Back or a
 * reload, that is no news any more.
 */
export function useNews<News extends object>(): Partial<News> {
  const { state } = useLocation() as { state: News | null };
  return (useNavigationType() !== "POP" && state) || NOTHING;
}

/** Belongs on the main heading of a screen. Moving to it also moves focus, as loading a page would. */
export function useScreenHeading(title: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const wentBack = useNavigationType() === "POP";
  // The page moves focus to the idea that was just saved instead.
  const isElsewhere = useNews<{ saved: string }>().saved !== undefined;
  useEffect(() => {
    document.title = `${title} · ${m.app_name()}`;
  }, [title]);
  // Before the screen is painted. Any later, and it could take focus away from a field that
  // someone has already started typing in.
  useLayoutEffect(() => {
    // Going back should return to the same scroll position.
    if (!isFirstScreen && !isElsewhere) heading.current?.focus({ preventScroll: wentBack });
    isFirstScreen = false;
    // Only when the screen appears.
  }, []);
  return heading;
}

type Back = { to: string; label: string };
type Props = {
  title: string;
  intro?: ReactNode;
  /** The screen that this one belongs to. */
  back?: Back;
  /** For screens with more than one column. */
  isWide?: boolean;
  /** Puts the heading inside something else. */
  frame?: (heading: ReactNode) => ReactNode;
  children?: ReactNode;
};

/** One screen of the organiser app. */
export function Screen({ title, intro, back, isWide = false, frame, children }: Props) {
  const ref = useScreenHeading(title);
  const heading = (
    <>
      <h1 ref={ref} tabIndex={-1} className={`font-extrabold long-words ${titleSize(title)}`}>
        {title}
      </h1>
      {intro && <p className="mt-1 text-lg text-muted">{intro}</p>}
    </>
  );
  return (
    <main className={`${column} pt-5 pb-10`}>
      <div className={isWide ? "" : "max-w-2xl"}>
        {back && (
          <Link to={back.to} className={buttonStyle("quiet", "mb-1 -ml-2 text-left wrap-anywhere")}>
            <Icon name="back" className="size-4" />
            {back.label}
          </Link>
        )}
        {frame ? frame(heading) : heading}
        {children}
      </div>
    </main>
  );
}

/** For a form that someone left without saving and has now come back to. */
export function Unsaved({ onDiscard }: { onDiscard: () => void }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 rounded-md bg-tint px-4 py-1.5">
      <p className="font-medium">{m.unsaved()}</p>
      <Button look="quiet" className="-mr-2" onClick={onDiscard}>
        {m.discard()}
      </Button>
    </div>
  );
}

/** Everything the organiser sees starts at the same left edge. */
export const column = "mx-auto w-full max-w-5xl px-4 sm:px-6";

export function Loading() {
  return (
    <div className={`${column} animate-appear pt-10`}>
      <p className="text-lg text-muted">{m.loading_page()}</p>
      <EmptyCards count={4} className="mt-5 grid gap-4 md:grid-cols-2" />
    </div>
  );
}

export const NotFound = () => <Screen title={m.not_found_title()} intro={m.not_found_body()} />;

export function Notice({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="not-first:mt-6 rounded-md border-2 border-danger bg-surface p-4 font-medium"
    >
      {children}
    </div>
  );
}
