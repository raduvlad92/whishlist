import { type ReactNode, useState } from "react";
import { Button } from "./Button.tsx";
import { Icon } from "./Icon.tsx";

type Props = {
  title: string;
  /** Because something in here is already filled in. */
  startsOpen: boolean;
  /** Something in here needs attention, so it can't stay hidden. */
  hasProblem: boolean;
  children: ReactNode;
};

/** Settings that most people leave alone. */
export function More({ title, startsOpen, hasProblem, children }: Props) {
  const [wasOpened, setWasOpened] = useState(startsOpen);
  const isOpen = wasOpened || hasProblem;
  return (
    <div>
      <Button
        look="quiet"
        className="-ml-2"
        aria-expanded={isOpen}
        onClick={() => setWasOpened(!isOpen)}
      >
        <Icon name={isOpen ? "up" : "down"} className="size-4" />
        {title}
      </Button>
      {isOpen && <div className="mt-3 grid gap-6">{children}</div>}
    </div>
  );
}
