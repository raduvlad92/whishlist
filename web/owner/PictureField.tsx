import { useId, useRef } from "react";
import { type Picture, PICTURE_TYPES } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { OwnPicture } from "./OwnPicture.tsx";
import type { Upload } from "./useUpload.ts";

type Props = {
  picture: Picture | null;
  /** The idea that it belongs to. */
  title: string;
  /** Because the preview beside the form shows it large already. */
  isSmall: boolean;
  upload: Upload;
  onRemove: () => void;
};

/** Whatever goes wrong here, the rest of the form can still be saved. */
export function PictureField({ picture, title, isSmall, upload, onRemove }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { isBusy, isDone, problem } = upload.status;
  const news = isBusy ? m.picture_adding() : isDone && picture ? m.picture_added() : problem;
  return (
    <div role="group" aria-labelledby={`${id}-name`}>
      <p id={`${id}-name`} className="font-bold">
        {m.picture()}
      </p>
      <p id={`${id}-hint`} className="text-muted">
        {m.picture_hint()}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        {picture && (
          <OwnPicture
            picture={picture}
            size={isSmall ? "small" : "large"}
            alt={m.picture_of({ title })}
          />
        )}
        <label
          className={buttonStyle(
            picture ? "quiet" : "choice",
            "relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent",
          )}
        >
          <Icon name="picture" />
          {picture ? m.picture_replace() : m.picture_add()}
          <input
            ref={input}
            type="file"
            accept={PICTURE_TYPES.join()}
            aria-describedby={`${id}-hint`}
            // As large as its label, so that files can be dropped on it.
            className="absolute inset-0 w-full cursor-[inherit] opacity-0"
            onChange={({ target }) => {
              const [file] = target.files ?? [];
              if (file) upload.start(file);
              // So that the same file can be chosen again.
              target.value = "";
            }}
          />
        </label>
        {picture && (
          <Button
            look="plain"
            onClick={() => {
              input.current?.focus();
              onRemove();
            }}
          >
            <Icon name="remove" />
            {m.picture_remove()}
          </Button>
        )}
      </div>
      <p
        role="status"
        className={`not-empty:mt-1.5 ${problem ? "font-medium text-danger" : "text-muted"}`}
      >
        {news}
      </p>
    </div>
  );
}
