import { type ReactNode, useState } from "react";
import { Button } from "./Button.tsx";
import { Icon, type IconName } from "./Icon.tsx";

type Props = {
  icon: IconName;
  /** What was decided for them, or what this is about. */
  title: string;
  hint?: string | undefined;
  /** Something in here needs attention, so it can't stay hidden. */
  hasProblem?: boolean;
  /** For something that fills the row from one edge to the other. */
  isFlush?: boolean;
  children: ReactNode;
};

/** A row in a `Panel` that says what is going to happen. Whoever wants it otherwise opens it. */
export function Fold({ icon, title, hint, children, ...props }: Props) {
  const { hasProblem = false, isFlush = false } = props;
  const [wasOpened, setWasOpened] = useState(false);
  const isOpen = wasOpened || hasProblem;
  return (
    <div>
      <Button
        look="row"
        className="min-h-14"
        aria-expanded={isOpen}
        onClick={() => setWasOpened(!isOpen)}
      >
        <Icon name={icon} className="size-6" />
        <span className="min-w-0 flex-1">
          <span className="block wrap-anywhere">{title}</span>
          {hint && (
            <span className="line-clamp-2 text-sm leading-snug font-normal text-muted wrap-anywhere">
              {hint}
            </span>
          )}
        </span>
        <Icon name={isOpen ? "up" : "down"} className="size-4" />
      </Button>
      {isOpen && (
        <div
          className={`motion-safe:animate-unfold ${isFlush ? "border-t border-line" : "grid gap-4 px-4 pt-1 pb-4"}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}
