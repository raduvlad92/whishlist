import { useEffect, useState } from "react";
import type { Picture, PictureSize } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { PictureView } from "../ui/PictureView.tsx";
import { useToken } from "./auth.tsx";
import { fetchPicture, fileOf } from "./pictures.ts";

type Props = { picture: Picture; size: PictureSize; alt: string; className?: string | undefined };

/** A picture of the organiser who is signed in. */
export function OwnPicture({ picture: { id, width, height }, size, ...props }: Props) {
  const getToken = useToken();
  /** The picture that turned out to be missing, or to be there by now. */
  const [answer, setAnswer] = useState<{ id: string; isThere: boolean } | null>(null);
  const src = fileOf(id, size);
  useEffect(() => {
    if (src) return;
    let isCurrent = true;
    const fetched = fetchPicture(id, size, getToken);
    void fetched.then((isThere) => isCurrent && setAnswer({ id, isThere }));
    return () => void (isCurrent = false);
  }, [src, id, size, getToken]);
  if (!src && answer?.id === id && !answer.isThere) return null;
  return <PictureView picture={{ id, width, height }} size={size} src={src} {...props} />;
}

/** The own cover of a list, for wherever the list looks like a gift. Its title says enough. */
export const coverOf = ({ cover }: { cover: Picture | null }) =>
  cover
    ? (size: PictureSize, className: string) => (
        <OwnPicture picture={cover} size={size} alt="" className={className} />
      )
    : undefined;

/** The picture for the card of an idea. */
export const pictureOf = ({ picture, title }: { picture: Picture | null; title: string }) =>
  picture
    ? (size: PictureSize, className?: string) => (
        <OwnPicture
          picture={picture}
          size={size}
          alt={m.picture_of({ title })}
          className={className}
        />
      )
    : undefined;
