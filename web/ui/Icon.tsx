import { useState } from "react";

const STAR = "M12 3.5l2.7 5.5 6 .9-4.350 4.250 1 6L12 17.3l-5.350 2.850 1-6L3.3 9.9l6-.9Z";

const paths = {
  search: "M10.5 17a6.5 6.5 0 1 0 0-13a6.5 6.5 0 0 0 0 13ZM15.5 15.5L20 20",
  sliders:
    "M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5ZM8 19.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5Z",
  down: "M6 9l6 6 6-6",
  up: "M6 15l6-6 6 6",
  back: "M15 5l-7 7 7 7",
  next: "M9 5l7 7-7 7",
  /** Leaves this site. */
  out: "M9 7h8v8M17 7L7 17",
  plus: "M12 5v14M5 12h14",
  check: "M5 13l4.5 4.5L19 7",
  globe: "M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18ZM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18",
  share: "M12 15V4M8 8l4-4 4 4M5 13v7h14v-7",
  copy: "M9 8h11v12H9zM15 8V4H4v12h5",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6",
  /** Goes round while something is on its way. */
  busy: "M12 4a8 8 0 1 1-8 8",
  link: "M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700L12 6.300M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700L12 17.700",
  tag: "M4 12V4h8l8.500 8.500-8 8zM8 8h.01",
  note: "M5 7h14M5 12h14M5 17h8",
  people:
    "M9 11a3.500 3.500 0 1 0 0-7a3.500 3.500 0 0 0 0 7ZM2.500 20c0-7 13-7 13 0M16 4.500a3.500 3.500 0 0 1 0 6.200M18.500 14.500c2 .8 3 2.700 3 5.500",
  person: "M12 11a3.500 3.500 0 1 0 0-7a3.500 3.500 0 0 0 0 7ZM5 20c0-7.500 14-7.500 14 0",
  /** How many of something. */
  stack: "M12 4l9 4.500-9 4.500-9-4.500zM3.500 12.500L12 17l8.500-4.500M3.500 16.500L12 21l8.500-4.500",
  calendar: "M4 6h16v14H4zM4 10.500h16M8.500 3.500V7M15.500 3.500V7",
  message: "M4 5h16v11h-9l-4 4v-4H4z",
  edit: "M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19 4 20Z",
  remove: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  close: "M6 6l12 12M18 6L6 18",
  picture: "M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9h.01",
  sort: "M8 5v14M4.5 15.500L8 19l3.500-3.500M16 19V5M12.500 8.500L16 5l3.500 3.500",
  hidden:
    "M4 12c4-7 12-7 16 0c-4 7-12 7-16 0ZM12 14.500a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5ZM5 19L19 5",
  /** To look at something that is not shown by itself. */
  look: "M4 12c4-7 12-7 16 0c-4 7-12 7-16 0ZM12 14.500a2.500 2.500 0 1 0 0-5a2.500 2.500 0 0 0 0 5Z",
  lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  renew: "M19.500 13a7.500 7.500 0 1 1-2-6.200L20 9M20 4v5h-5",
  off: "M12 4v8M7.500 6.500a7.500 7.500 0 1 0 9 0",
  /** The types of ideas. */
  idea: "M9 17c0-2-3-3.500-3-7a6 6 0 1 1 12 0c0 3.500-3 5-3 7ZM10 21h4",
  several: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  similar: "M4 10c3-5 5 3 8 0s5-5 8 0M4 17c3-5 5 3 8 0s5-5 8 0",
  dice: "M5 5h14v14H5zM9 9h.01M15 9h.01M9 15h.01M15 15h.01M12 12h.01",
  ticket: "M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v2M14 11v2M14 16v2",
  coins:
    "M9 15a5.500 5.500 0 1 0 0-11a5.500 5.500 0 0 0 0 11ZM16.500 9.200a5.500 5.500 0 1 1-7 8.100",
  star: STAR,
  star_empty: STAR,
} as const;

export type IconName = keyof typeof paths;

/** One that jumps a little whenever its state changes, as an answer to a press. */
export function LiveIcon({ state, className = "", ...icon }: LiveProps) {
  const [last, setLast] = useState({ state, hasChanged: false });
  if (last.state !== state) setLast({ state, hasChanged: true });
  const jump = last.hasChanged ? "motion-safe:animate-pop" : "";
  // A new one each time, because that is what starts an animation.
  return <Icon key={state} {...icon} className={`${className} ${jump}`} />;
}
type LiveProps = { state: string; name: IconName; className?: string };

/** Always beside words that say the same. */
export function Icon({ name, className = "size-5" }: { name: IconName; className?: string }) {
  const filled = name === "star" ? "fill-current" : "fill-none";
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 stroke-current stroke-2 ${filled} ${className}`}
    >
      <path d={paths[name]} />
    </svg>
  );
}
