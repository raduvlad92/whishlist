import type { ReactNode } from "react";
import type { Theme } from "../../shared/themes.ts";

const WIDTH = 600;
const HEIGHT = 120;

/** A picture for the top of a list, drawn in the colours of the theme around it. */
export function Cover({ theme, className = "h-24 sm:h-32" }: { theme: Theme; className?: string }) {
  const Motif = motifs[theme];
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      className={`w-full rounded-2xl bg-line ${className}`}
    >
      <Motif />
    </svg>
  );
}

const motifs: Record<Theme, () => ReactNode> = { calm: Hills, warm: Bunting, bright: Confetti };

function Hills() {
  return (
    <>
      <circle cx="400" cy="44" r="20" className="fill-mine" />
      <path d="M0 78Q110 30 240 70T470 62T600 74V120H0Z" className="fill-accent opacity-25" />
      <path d="M0 96Q130 58 290 90T600 84V120H0Z" className="fill-accent opacity-50" />
      <path d="M0 112Q180 84 340 106T600 104V120H0Z" className="fill-accent" />
    </>
  );
}

function Bunting() {
  const SPAN = 300;
  const sag = (x: number) => 18 + 34 * (1 - ((x % SPAN) / (SPAN / 2) - 1) ** 2);
  const flags = Array.from({ length: 15 }, (_, i) => 20 + i * 40);
  const fills = ["fill-accent", "fill-mine", "fill-surface"];
  return (
    <>
      <path d="M0 18Q150 86 300 18Q450 86 600 18" className="fill-none stroke-accent stroke-2" />
      {flags.map((x, i) => (
        <path
          key={x}
          d={`M${x - 14} ${sag(x - 14)}L${x + 14} ${sag(x + 14)}L${x} ${sag(x) + 36}Z`}
          className={fills[i % fills.length]}
        />
      ))}
    </>
  );
}

function Confetti() {
  // The R2 sequence: looks random, but no two pieces end up on top of each other.
  const pieces = Array.from({ length: 48 }, (_, i) => ({
    x: ((i * 0.7548777) % 1) * WIDTH,
    y: ((i * 0.5698403) % 1) * HEIGHT,
    turn: (i * 67) % 180,
  }));
  const fills = ["fill-accent", "fill-mine", "fill-surface"];
  return pieces.map(({ x, y, turn }, i) => {
    const className = fills[i % fills.length];
    return i % 5 === 0 ? (
      <circle key={i} cx={x} cy={y} r="5" className={className} />
    ) : (
      <rect
        key={i}
        width="14"
        height="6"
        rx="2"
        transform={`translate(${x} ${y}) rotate(${turn})`}
        className={className}
      />
    );
  });
}
