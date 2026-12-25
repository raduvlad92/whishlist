const paths = {
  search: "M10.5 17a6.5 6.5 0 1 0 0-13a6.5 6.5 0 0 0 0 13ZM15.5 15.5L20 20",
  sliders: "M4 7h9M19 7h1M4 17h1M11 17h9M16 9.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5ZM8 19.5a2.5 2.5 0 1 0 0-5a2.5 2.5 0 0 0 0 5Z",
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
  edit: "M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19 4 20Z",
  remove: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  star: "M12 3.5l2.7 5.5 6 .9-4.350 4.250 1 6L12 17.3l-5.350 2.850 1-6L3.3 9.9l6-.9Z",
} as const;

export type IconName = keyof typeof paths;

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
