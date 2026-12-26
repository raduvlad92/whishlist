import { type ReactNode, useId } from "react";
import type { Theme } from "../../shared/themes.ts";
import { useTheme } from "./Themed.tsx";

type Tile = { size: number; Print: () => ReactNode };

/** The wrapping paper of the theme around it. Fills its parent. */
export function Paper({ scale = 1 }: { scale?: number }) {
  const id = useId();
  const { size, Print } = tiles[useTheme()];
  return (
    <svg aria-hidden className="only-colour absolute inset-0 size-full bg-paper">
      <pattern
        id={id}
        width={size}
        height={size}
        patternUnits="userSpaceOnUse"
        patternTransform={`scale(${scale})`}
      >
        <Print />
      </pattern>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

const tiles: Record<Theme, Tile> = {
  calm: { size: 112, Print: Leaves },
  warm: { size: 104, Print: Flowers },
  bright: { size: 144, Print: Shapes },
};

/** Sprigs side by side, every second one half a leaf higher. */
function Leaves() {
  const leaf = "M0 0C2 -20 12 -30 26 -32C26 -16 18 -4 0 0Z";
  const sprig = (x: number, shift: number, className: string) =>
    [-1, 0, 1, 2, 3].map((step) => (
      <g key={`${x}${step}`} transform={`translate(${x} ${step * 37.333 + shift})`}>
        <path d={leaf} className={className} />
        <path d={leaf} transform="scale(-1 1)" className={className} />
        <path d="M0 0V-37.4" className="stroke-print-b stroke-2" />
      </g>
    ));
  return (
    <>
      {sprig(28, 30, "fill-print-a")}
      {sprig(84, 48, "fill-print-b")}
      {[14, 51.3, 88.7].map((y) => (
        <circle key={y} cx="28" cy={y + 5} r="3.5" className="fill-print-c" />
      ))}
    </>
  );
}

function Flowers() {
  const flower = (x: number, y: number, petal: string, middle: string) => (
    <g transform={`translate(${x} ${y})`}>
      {[0, 60, 120, 180, 240, 300].map((turn) => (
        <ellipse
          key={turn}
          cy="-14"
          rx="7.5"
          ry="11"
          transform={`rotate(${turn})`}
          className={petal}
        />
      ))}
      <circle r="6.5" className={middle} />
    </g>
  );
  return (
    <>
      {flower(26, 26, "fill-print-b", "fill-print-c")}
      {flower(78, 78, "fill-print-a", "fill-print-b")}
      {[
        [78, 26],
        [26, 78],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="5" className="fill-print-c" />
      ))}
    </>
  );
}

function Shapes() {
  return (
    <>
      <circle cx="24" cy="24" r="14" className="fill-print-a" />
      <path d="M58 34A16 16 0 0 1 90 34Z" className="fill-print-b" />
      <path d="M106 36L120 10L134 36Z" className="fill-print-c" />
      <path d="M9 62H39M9 72H39M9 82H39" className="stroke-print-b stroke-4" />
      <path d="M58 86L74 58L90 86Z" className="fill-print-a" />
      <circle cx="120" cy="72" r="11" className="fill-none stroke-print-a stroke-6" />
      <path d="M10 106A28 28 0 0 1 38 134H10Z" className="fill-print-c" />
      <path d="M74 106V136M59 121H89" className="stroke-print-c stroke-8" />
      <path
        d="M106 106A14 14 0 0 0 134 106ZM106 121A14 14 0 0 0 134 121Z"
        className="fill-print-b"
      />
    </>
  );
}
