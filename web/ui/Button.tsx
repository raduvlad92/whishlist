import type { ComponentProps, ReactNode } from "react";

/**
 * The one thing to do next stands on an edge, like a key. Everything else lies flat. High contrast
 * colours take away the edge and all colour, so there a border or a line says "press me". Whatever
 * happens below a mouse also happens below a finger, where nothing else answers the press.
 */
const looks = {
  primary:
    "min-h-12 bg-accent px-5 text-on-accent shadow-[0_3px_0_var(--color-accent-strong)] hover:bg-accent-strong active:translate-y-0.75 active:shadow-none forced-colors:border-2",
  secondary:
    "min-h-12 border-2 border-accent bg-surface px-4.5 text-accent hover:bg-tint active:bg-tint",
  /** For one of several equal choices, where a column of strong buttons would shout. */
  choice:
    "min-h-11 border-2 border-accent bg-surface px-3.5 text-accent hover:bg-accent hover:text-on-accent active:bg-accent active:text-on-accent",
  /** For actions beside more important ones. */
  quiet:
    "min-h-11 px-2 text-accent decoration-2 underline-offset-4 hover:underline active:underline forced-colors:underline",
  /** For ways out, and for whatever ends or removes something. */
  plain:
    "min-h-11 px-2 text-muted decoration-2 underline-offset-4 hover:text-ink hover:underline active:text-ink active:underline forced-colors:underline",
  /** For things to do that are rarely needed, one below the other in a `Panel`. */
  row: "min-h-13 w-full justify-start gap-3 rounded-none px-4 text-left hover:bg-tint active:bg-tint focus-visible:-outline-offset-3 *:[svg]:text-accent",
};

type Look = keyof typeof looks;

export const buttonStyle = (look: Look = "primary", className = "") =>
  `inline-flex min-w-11 items-center justify-center gap-2 rounded-md py-1.5 text-center leading-tight font-bold transition-[translate,background-color] duration-100 disabled:cursor-not-allowed disabled:opacity-60 aria-disabled:cursor-not-allowed aria-disabled:opacity-60 ${looks[look]} ${className}`;

type ButtonProps = ComponentProps<"button"> & {
  look?: Look;
  /**
   * Waits for an answer and ignores presses until then. Unlike `disabled`, it keeps the focus, for
   * a button that is still there afterwards.
   */
  busy?: boolean;
};

export function Button({ look = "primary", className = "", busy, onClick, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={buttonStyle(look, className)}
      aria-disabled={busy || undefined}
      onClick={busy ? undefined : onClick}
      {...props}
    />
  );
}

type WordsProps = { isBusy: boolean; busy: string; children: ReactNode };

/**
 * What a button says, and what it says while it works. Both take up room from the start, so the
 * button keeps its width and the one beside it stays below the finger.
 */
export function Words({ isBusy, busy, children }: WordsProps) {
  return (
    <span className="grid *:col-start-1 *:row-start-1">
      <span aria-hidden={isBusy} className={isBusy ? "invisible" : ""}>
        {children}
      </span>
      <span aria-hidden={!isBusy} className={isBusy ? "" : "invisible"}>
        {busy}
      </span>
    </span>
  );
}
