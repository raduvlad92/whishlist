import { useId, useRef } from "react";
import { PICTURE_TYPES } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { OwnPicture } from "./OwnPicture.tsx";
import type { PictureChoice } from "./usePicture.ts";

type Props = {
  /** Unless it is just the picture of an idea. */
  label?: string;
  choice: PictureChoice;
  /** Says who will see it. */
  hint: string;
  /** The idea or list that it belongs to. */
  title: string;
  /** For a form that shows it large somewhere else already. */
  isSmall?: boolean;
  /** What it will look like, if that is not all of it. */
  look?: string;
  /** Takes another one from the page of a shop, if it has more. */
  onAnother?: (() => void) | undefined;
};

/** Whatever goes wrong here, the rest of the form can still be saved. */
export function PictureField(props: Props) {
  const { label = m.picture(), choice, hint, title, isSmall = false, look, onAnother } = props;
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const { shown: picture, status, start, remove } = choice;
  const { isBusy, isDone, problem } = status;
  const news = isBusy ? m.picture_adding() : isDone && picture ? m.picture_added() : problem;
  return (
    <div role="group" aria-labelledby={`${id}-name`}>
      <p id={`${id}-name`} className="font-bold">
        {label}
      </p>
      <p id={`${id}-hint`} className="text-muted">
        {hint}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        {picture && (
          <OwnPicture
            picture={picture}
            size={isSmall ? "small" : "large"}
            alt={m.picture_of({ title })}
            className={look}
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
              if (file) start(file);
              // So that the same file can be chosen again.
              target.value = "";
            }}
          />
        </label>
        {onAnother && (
          <Button look="quiet" busy={isBusy} onClick={onAnother}>
            {m.picture_from_shop()}
          </Button>
        )}
        {picture && (
          <Button
            look="plain"
            onClick={() => {
              input.current?.focus();
              remove();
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
