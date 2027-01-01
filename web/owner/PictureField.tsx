import { type ReactNode, type RefObject, useId, useRef } from "react";
import { flushSync } from "react-dom";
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
  /** What it will look like, if that is not all of it. */
  look?: string;
  /** Takes another one from the page of a shop, if it has more. */
  onAnother?: (() => void) | undefined;
};

/** Whatever goes wrong here, the rest of the form can still be saved. */
export function PictureField({ label = m.picture(), choice, hint, title, look, ...props }: Props) {
  const id = useId();
  const { picture, input, actions, news } = useChoice(choice, props.onAnother);
  return (
    <div role="group" aria-labelledby={`${id}-name`}>
      <p id={`${id}-name`} className="font-bold">
        {label}
      </p>
      <p id={`${id}-hint`} className="text-muted">
        {hint}
      </p>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
        {picture ? (
          <>
            <OwnPicture
              picture={picture}
              size="large"
              alt={m.picture_of({ title })}
              className={look}
            />
            {actions}
          </>
        ) : (
          <FileButton
            input={input}
            choice={choice}
            describedBy={`${id}-hint`}
            className={buttonStyle("choice")}
          >
            <Icon name="picture" />
            {m.picture_add()}
          </FileButton>
        )}
      </div>
      {news}
    </div>
  );
}

type TileProps = Pick<Props, "choice" | "title" | "onAnother"> & {
  /** Whether a shop may still bring one. */
  isLooking: boolean;
};

/** The picture at the top of an idea, where it is for everyone who sees the idea later. */
export function PictureTile({ choice, title, onAnother, isLooking }: TileProps) {
  const { picture, input, actions, news } = useChoice(choice, onAnother);
  const isBusy = choice.status.isBusy || isLooking;
  return (
    <div role="group" aria-label={m.picture()} className="flex flex-col bg-tint p-3">
      {picture ? (
        <div className="flex items-center justify-center gap-x-4 lg:flex-col">
          <div className="min-w-0 flex-1">
            <OwnPicture
              // Each one comes in by itself, also the next one from the shop.
              key={picture.id}
              picture={picture}
              size="large"
              alt={m.picture_of({ title })}
              className="mx-auto h-auto max-h-33 w-auto max-w-full rounded-sm motion-safe:animate-unfold lg:max-h-80"
            />
          </div>
          <div className="flex flex-col items-start *:whitespace-nowrap lg:-mb-1.5 lg:flex-row lg:flex-wrap lg:justify-center lg:pt-1.5 lg:*:gap-1.5 lg:*:px-1.5 lg:*:text-sm">
            {actions}
          </div>
        </div>
      ) : (
        <FileButton
          input={input}
          choice={choice}
          className="flex min-h-16 flex-1 items-center justify-center gap-3 rounded-sm border-2 border-dashed border-edge p-3 text-center leading-tight font-bold text-accent hover:border-accent hover:bg-surface lg:min-h-72 lg:flex-col"
        >
          <Icon
            name={isBusy ? "busy" : "picture"}
            className={`size-8 stroke-[1.5] lg:size-12 ${isBusy ? "motion-safe:animate-spin" : ""}`}
          />
          {m.picture_add()}
        </FileButton>
      )}
      {news}
    </div>
  );
}

/** What can be done with the picture in a form, and what came of it. */
function useChoice(choice: PictureChoice, onAnother: (() => void) | undefined) {
  const input = useRef<HTMLInputElement>(null);
  const { shown: picture, status, remove } = choice;
  const { isBusy, isDone, problem } = status;
  const actions = (
    <>
      <FileButton input={input} choice={choice} className={buttonStyle("quiet")}>
        <Icon name="picture" />
        {m.picture_replace()}
      </FileButton>
      {onAnother && (
        <Button look="quiet" busy={isBusy} onClick={onAnother}>
          <Icon name="next" />
          {m.picture_from_shop()}
        </Button>
      )}
      <Button
        look="plain"
        onClick={() => {
          // This button is gone then, and there is another one for adding a picture.
          flushSync(remove);
          input.current?.focus();
        }}
      >
        <Icon name="remove" />
        {m.picture_remove()}
      </Button>
    </>
  );
  const news = (
    <p
      role="status"
      // Whoever sees the picture needs no words for it.
      className={
        isDone && picture
          ? "sr-only"
          : `text-center not-empty:mt-1.5 ${problem ? "font-medium text-danger" : "text-sm text-muted"}`
      }
    >
      {isBusy ? m.picture_adding() : isDone && picture ? m.picture_added() : problem}
    </p>
  );
  return { picture, input, actions, news };
}

type FileButtonProps = {
  input: RefObject<HTMLInputElement | null>;
  choice: Pick<PictureChoice, "start">;
  describedBy?: string;
  className: string;
  children: ReactNode;
};

/** Files can also be dropped on it. */
function FileButton({ input, choice, describedBy, className, children }: FileButtonProps) {
  return (
    <label
      className={`relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${className}`}
    >
      {children}
      <input
        ref={input}
        type="file"
        accept={PICTURE_TYPES.join()}
        aria-describedby={describedBy}
        // As large as its label.
        className="absolute inset-0 w-full cursor-[inherit] opacity-0"
        onChange={({ target }) => {
          const [file] = target.files ?? [];
          if (file) choice.start(file);
          // So that the same file can be chosen again.
          target.value = "";
        }}
      />
    </label>
  );
}
