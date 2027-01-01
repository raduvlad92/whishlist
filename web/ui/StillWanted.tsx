import type { Copies } from "../../shared/commitments.ts";
import { m } from "../paraglide/messages.js";
import { Icon } from "./Icon.tsx";

/** For an idea that several people can get. Without it, everybody would wait for somebody else. */
export function StillWanted({ left }: { left: Copies }) {
  return (
    <p className="mt-2 flex items-center gap-1.5 font-semibold text-accent">
      <Icon name="stack" className="size-5" />
      {left === "any" ? m.wanted_any() : m.wanted_left({ count: left })}
    </p>
  );
}
