import type { ReactNode } from "react";
import type { PictureSize } from "../../shared/pictures.ts";
import { Bow } from "./Bow.tsx";
import { Paper } from "./Paper.tsx";

/**
 * A small wrapped gift. Beside a list it stands for that list. Beside an idea it says that somebody
 * has it, so organisers must never see one there.
 */
export function Parcel({ className = "size-14" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`only-colour relative block shrink-0 overflow-hidden rounded-sm ${className}`}
    >
      <Paper scale={0.4} />
      <span className="absolute inset-y-0 left-[28%] w-[17%] bg-ribbon" />
      <span className="absolute inset-x-0 top-[32%] h-[17%] bg-ribbon" />
    </span>
  );
}

/** Small enough to count at a glance, where a pattern would only be noise. */
export function Dot() {
  return (
    <span className="only-colour relative block aspect-square overflow-hidden rounded-xs bg-paper">
      <span className="absolute inset-y-0 left-[30%] w-[20%] bg-ribbon" />
      <span className="absolute inset-x-0 top-[34%] h-[20%] bg-ribbon" />
    </span>
  );
}

/** The top of a card about a gift that is yours. `isNew` wraps it before their eyes. */
export function Wrapping({ isNew }: { isNew: boolean }) {
  return (
    <div
      aria-hidden
      className={`only-colour relative h-15 shrink-0 overflow-hidden ${isNew ? "motion-safe:animate-unroll" : ""}`}
    >
      <Paper scale={0.6} />
      <div
        className={`absolute inset-x-0 top-1/2 h-5 -translate-y-1/2 border-y-2 border-ribbon-fold bg-ribbon ${isNew ? "motion-safe:animate-pull" : ""}`}
      />
      <Bow
        className={`absolute top-1/2 left-4 w-20 -translate-y-1/2 ${isNew ? "motion-safe:animate-tie" : ""}`}
      />
    </div>
  );
}

type PresentProps = {
  className: string;
  /** Covers the gift, as long as there is one. */
  picture?: ((size: PictureSize, className: string) => ReactNode) | undefined;
};

/** A wrapped gift that takes up one side of a card. */
export function Present({ className, picture }: PresentProps) {
  return (
    <div aria-hidden className={`only-colour relative shrink-0 overflow-hidden ${className}`}>
      <Paper scale={0.6} />
      <div className="absolute inset-y-0 left-1/2 w-5 -translate-x-1/2 border-x-2 border-ribbon-fold bg-ribbon" />
      <div className="absolute inset-x-0 top-1/2 h-5 -translate-y-1/2 border-y-2 border-ribbon-fold bg-ribbon" />
      <Bow className="absolute top-1/2 left-1/2 w-20 -translate-1/2" />
      {picture?.("large", "absolute inset-0 size-full bg-tint object-cover object-[50%_35%]")}
    </div>
  );
}
