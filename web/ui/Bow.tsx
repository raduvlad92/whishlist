/** As it sits on a parcel, seen from the front. The knot is in the middle. */
export function Bow({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 160 116" className={className}>
      <path d="M72 60L38 108L56 105L66 116L88 66Z" className="fill-ribbon-fold" />
      <path d="M88 60L122 108L104 105L94 116L72 66Z" className="fill-ribbon-fold" />
      <path d="M80 55C62 17 14 1 7 29C0 63 44 79 80 61Z" className="fill-ribbon" />
      <path d="M80 55C98 17 146 1 153 29C160 63 116 79 80 61Z" className="fill-ribbon" />
      <path d="M78 58C60 39 32 27 25 37C20 51 50 63 78 58Z" className="fill-ribbon-fold" />
      <path d="M82 58C100 39 128 27 135 37C140 51 110 63 82 58Z" className="fill-ribbon-fold" />
      <rect x="67" y="44" width="26" height="28" rx="6" className="fill-ribbon" />
      <path d="M74 49V67M86 49V67" className="stroke-ribbon-fold stroke-2" />
    </svg>
  );
}
