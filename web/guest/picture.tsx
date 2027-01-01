import type { Picture, PictureSize } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { PictureView } from "../ui/PictureView.tsx";

// Our server checks each time that this browser may see it.
const addressOf = (publicId: string, { id }: Picture, size: PictureSize) =>
  `/api/guest/lists/${publicId}/pictures/${id}/${size}`;

/** The organiser's own cover. The title below it says enough. */
export const coverOf = (publicId: string, cover: Picture | null) =>
  cover
    ? (size: PictureSize, className: string) => (
        <PictureView
          picture={cover}
          size={size}
          src={addressOf(publicId, cover, size)}
          alt=""
          className={className}
          isUrgent
        />
      )
    : undefined;

/** The picture for the card of an idea. */
export const pictureOf = (
  publicId: string,
  { picture, title }: { picture: Picture | null; title: string },
) =>
  picture
    ? (size: PictureSize, className?: string) => (
        <PictureView
          picture={picture}
          size={size}
          src={addressOf(publicId, picture, size)}
          alt={m.picture_of({ title })}
          className={className}
        />
      )
    : undefined;
