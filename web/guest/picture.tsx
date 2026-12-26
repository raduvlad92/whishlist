import type { Picture, PictureSize } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { PictureView } from "../ui/PictureView.tsx";

/** The picture for the card of an idea. Our server checks each time that this browser may see it. */
export const pictureOf = (
  publicId: string,
  { picture, title }: { picture: Picture | null; title: string },
) =>
  picture
    ? (size: PictureSize) => (
        <PictureView
          picture={picture}
          size={size}
          src={`/api/guest/lists/${publicId}/pictures/${picture.id}/${size}`}
          alt={m.picture_of({ title })}
        />
      )
    : undefined;
