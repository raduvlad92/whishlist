import type { Kind } from "../../shared/kinds.ts";
import type { Picture } from "../../shared/pictures.ts";
import { Icon } from "../ui/Icon.tsx";
import { kindIcon } from "../ui/words.ts";
import { OwnPicture } from "./OwnPicture.tsx";

type Props = {
  idea: { kind: Kind; picture: Picture | null };
  className?: string;
};

/** The picture of an idea in front of its name, or else a sign for what type of idea it is. */
export function Thumb({ idea: { kind, picture }, className = "size-12" }: Props) {
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-sm bg-tint text-accent ${className}`}
    >
      {picture ? (
        <OwnPicture
          picture={picture}
          size="small"
          alt=""
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <Icon name={kindIcon[kind]} />
      )}
    </span>
  );
}
