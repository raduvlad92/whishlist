import { useState } from "react";
import type { Picture, PictureSize } from "../../shared/pictures.ts";

const SQUARE = "size-16 rounded-sm bg-tint object-cover sm:size-20";

/**
 * Never cut off, because people should recognise it in a shop. One side is given and the other
 * follows from it, so that a wide picture doesn't leave a gap below. One on white melts into the
 * card, and any other looks like a photo that lies on it.
 */
const photo = ({ width, height }: Picture) =>
  `rounded-sm ${width > height ? "h-auto w-24 min-[24rem]:w-28 sm:w-40 xl:w-32" : "h-24 w-auto min-[24rem]:h-28 sm:h-40 xl:h-32"}`;

/**
 * What `Cover` does with a large one. Phones take pictures of this shape. If one is taller, most of
 * what is cut off is at the bottom, because faces are near the top.
 */
export const COVER = "aspect-4/3 w-full rounded-sm object-cover object-[50%_35%]";

type Props = {
  picture: Picture;
  size: PictureSize;
  /** Null until it is known. */
  src: string | null;
  /** Empty if the words beside it say enough. */
  alt: string;
  className?: string | undefined;
  /** At the top of the page, where people look first. All others wait until they are close. */
  isUrgent?: boolean;
};

/** Has its place from the start, so nothing moves once it is there. Gives it up if it never comes. */
export function PictureView({ picture, size, src, alt, ...props }: Props) {
  const { className = size === "small" ? SQUARE : photo(picture), isUrgent = false } = props;
  const [failed, setFailed] = useState<string | null>(null);
  const { width, height } = picture;
  const look = `block shrink-0 ${className}`;
  if (src === null) return <svg aria-hidden viewBox={`0 0 ${width} ${height}`} className={look} />;
  if (src === failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={isUrgent ? "eager" : "lazy"}
      fetchPriority={isUrgent ? "high" : "auto"}
      decoding="async"
      onError={() => setFailed(src)}
      className={look}
    />
  );
}
