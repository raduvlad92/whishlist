import { useState } from "react";
import type { Picture, PictureSize } from "../../shared/pictures.ts";

const looks: Record<PictureSize, string> = {
  // Never cut off, because people should recognise it in a shop. Only as large as the picture itself,
  // so that one on white melts into the card, and any other looks like a photo that lies on it.
  large: "h-auto max-h-full w-auto max-w-full rounded-sm",
  small: "size-16 rounded-sm bg-tint object-cover sm:size-20",
};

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
  const { className = looks[size], isUrgent = false } = props;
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
