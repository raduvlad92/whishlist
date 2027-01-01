import { type ReactNode, type Ref, useState } from "react";
import type { PictureSize } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { Bow } from "./Bow.tsx";
import { Button } from "./Button.tsx";
import { Paper } from "./Paper.tsx";
import { COVER } from "./PictureView.tsx";
import { titleSize } from "./words.ts";

type Props = {
  title: string;
  /** What the organiser says to everyone who opens the link. */
  greeting?: string | null;
  /** The organiser's own, stuck on the tag. */
  picture?: ((size: PictureSize, className: string) => ReactNode) | undefined;
  level?: 1 | 2;
  /** For the first thing that anyone ever sees of the app. */
  isLarge?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  /** Can move the knot: `--x` and `--y` say where the ribbons cross. */
  className?: string;
  children?: ReactNode;
};

/** A wrapped gift, seen from close up. Its tag says what the list is about. */
export function Cover({ title, greeting, picture, level = 1, headingRef, ...props }: Props) {
  const { className = "", isLarge = false, children } = props;
  const Heading = `h${level}` as const;
  return (
    <div className={`cover relative isolate overflow-hidden ${className}`}>
      <div aria-hidden className="only-colour absolute inset-0 -z-10">
        <Paper />
        <div className="absolute inset-y-0 left-(--x) w-7 -translate-x-1/2 border-x-3 border-ribbon-fold bg-ribbon" />
        <div className="absolute inset-x-0 top-(--y) h-7 -translate-y-1/2 border-y-3 border-ribbon-fold bg-ribbon" />
        <Bow className="absolute top-(--y) left-(--x) w-28 -translate-x-1/2 -translate-y-1/2" />
      </div>
      <div className="relative pt-[calc(var(--y)+1.75rem)] pr-4 pb-5 pl-[calc(var(--x)-2.75rem)] drop-shadow-[0_4px_0_rgb(0_0_0/0.16)]">
        <div className="gift-tag max-w-md bg-surface px-5 pt-10 pb-4">
          {picture && <div className="mb-3 empty:hidden">{picture("large", COVER)}</div>}
          <Heading
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className={`font-extrabold long-words ${titleSize(title)} ${isLarge ? "lg:mb-3 lg:text-[2.75rem]" : ""}`}
          >
            {title}
          </Heading>
          {greeting && <Greeting key={greeting} text={greeting} />}
          {children}
        </div>
        {/* From the knot through the hole. */}
        <svg
          aria-hidden
          viewBox="0 0 24 36"
          className="absolute top-[calc(var(--y)+0.75rem)] left-(--x) h-9 w-6 -translate-x-1/2 fill-none stroke-ink stroke-2"
        >
          <path d="M9 0C4 12 5 26 11 36M15 0C21 12 19 26 11 36" />
        </svg>
      </div>
    </div>
  );
}

/** A long greeting must not push the gifts off the screen. */
function Greeting({ text }: { text: string }) {
  const [isLong, setIsLong] = useState(text.length > 160 || text.split("\n").length > 4);
  return (
    <>
      <p
        className={`mt-1.5 text-lg leading-snug whitespace-pre-line text-muted wrap-anywhere ${isLong ? "line-clamp-4 lg:line-clamp-8" : ""}`}
      >
        {text}
      </p>
      {isLong && (
        <Button look="quiet" className="-ml-2" onClick={() => setIsLong(false)}>
          {m.show_more()}
        </Button>
      )}
    </>
  );
}
