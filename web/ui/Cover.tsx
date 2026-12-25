import type { ReactNode, Ref } from "react";
import { Bow } from "./Bow.tsx";
import { Paper } from "./Paper.tsx";
import { titleSize } from "./words.ts";

type Props = {
  title: string;
  /** What the organiser says to everyone who opens the link. */
  greeting?: string | null;
  level?: 1 | 2;
  headingRef?: Ref<HTMLHeadingElement>;
  className?: string;
  children?: ReactNode;
};

/** A wrapped gift, seen from close up. Its tag says what the list is about. */
export function Cover({ title, greeting, level = 1, headingRef, className = "", children }: Props) {
  const Heading = `h${level}` as const;
  return (
    <div className={`relative isolate overflow-hidden [--x:4.25rem] [--y:4.75rem] ${className}`}>
      <div aria-hidden className="absolute inset-0 -z-10">
        <Paper />
        <div className="absolute inset-y-0 left-(--x) w-8 -translate-x-1/2 border-x-3 border-ribbon-fold bg-ribbon" />
        <div className="absolute inset-x-0 top-(--y) h-8 -translate-y-1/2 border-y-3 border-ribbon-fold bg-ribbon" />
        <Bow className="absolute top-(--y) left-(--x) w-34 -translate-x-1/2 -translate-y-1/2" />
      </div>
      <div className="relative max-w-md pt-[calc(var(--y)+2.75rem)] pr-6 pb-6 pl-[calc(var(--x)-2.75rem)]">
        <div className="gift-tag bg-surface px-6 pt-12 pb-5">
          <Heading
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className={`font-extrabold wrap-anywhere hyphens-auto ${titleSize(title)}`}
          >
            {title}
          </Heading>
          {greeting && (
            <p className="mt-2 text-lg wrap-anywhere whitespace-pre-line text-muted">{greeting}</p>
          )}
          {children}
        </div>
        {/* From the knot through the hole. */}
        <svg
          aria-hidden
          viewBox="0 0 24 62"
          className="absolute top-[calc(var(--y)+0.75rem)] left-(--x) h-15.5 w-6 -translate-x-1/2 fill-none stroke-ink stroke-2"
        >
          <path d="M9 0C2 20 4 45 11 62M15 0C24 19 22 43 11 62" />
        </svg>
      </div>
    </div>
  );
}
