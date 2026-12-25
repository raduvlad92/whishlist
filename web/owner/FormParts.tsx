import type { ReactNode } from "react";
import { Link } from "react-router";
import { CURRENCIES, type Currency } from "../../shared/money.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Field } from "../ui/Field.tsx";
import { Notice } from "./Screen.tsx";

export function CurrencyField(props: { value: Currency; onChange: (value: Currency) => void }) {
  return (
    <Field label={m.currency()}>
      {(control) => (
        <select
          {...control}
          value={props.value}
          onChange={(event) => props.onChange(event.target.value as Currency)}
        >
          {CURRENCIES.map((currency) => (
            <option key={currency}>{currency}</option>
          ))}
        </select>
      )}
    </Field>
  );
}

type ChoiceProps = {
  type: "radio" | "checkbox";
  name?: string;
  title: string;
  hint?: string | undefined;
  checked: boolean;
  isFlat?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  onChange: () => void;
};

/** A radio button or checkbox whose whole box can be pressed. Flat ones share a box with others. */
export function Choice({ title, hint, isFlat = false, invalid = false, ...input }: ChoiceProps) {
  return (
    <label
      className={`flex gap-3 p-3 ${input.disabled ? "" : "cursor-pointer"} ${isFlat ? "has-enabled:hover:bg-tint" : "rounded-md border-2 border-edge bg-surface hover:border-accent has-checked:border-accent has-checked:bg-tint"}`}
    >
      <input
        {...input}
        aria-invalid={invalid || undefined}
        className="mt-0.5 size-5 shrink-0 accent-accent"
      />
      <span className="min-w-0 wrap-anywhere">
        <span className={`block font-bold long-words ${input.disabled ? "text-muted" : ""}`}>
          {title}
        </span>
        {hint && <span className="block text-muted">{hint}</span>}
      </span>
    </label>
  );
}

type SelectedProps = {
  count: number;
  total: number;
  /** How many of them "Select all" would tick, if not all. */
  most?: number;
  error?: { id: string; text: string } | undefined;
  onChange: (all: boolean) => void;
};

/** Above a list of ideas to tick: how many are ticked, and all or none of them at once. */
export function Selected({ count, total, most = total, error, onChange }: SelectedProps) {
  const canAdd = count === 0 || count < most;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 bg-tint py-1.5 pr-1.5 pl-3">
      <p className="font-bold">{m.selected_count({ count, total })}</p>
      <Button look={count === 0 ? "choice" : "quiet"} onClick={() => onChange(canAdd)}>
        {canAdd ? m.select_all() : m.select_none()}
      </Button>
      {error && (
        <p id={error.id} className="w-full pb-1 font-medium text-danger">
          {error.text}
        </p>
      )}
    </div>
  );
}

type ActionBarProps = { notice?: ReactNode; isSecondStep?: boolean; children: ReactNode };

/**
 * The buttons that end a form, always in reach. Whatever goes wrong is said right above them,
 * because the end of a long form may be far away from what someone is looking at.
 */
export function ActionBar({ notice, isSecondStep = false, children }: ActionBarProps) {
  return (
    <div
      data-action-bar
      // The button that opened a second step was in the same place. Pressing it twice by accident
      // must not also answer what the second step asks.
      className={`sticky bottom-0 z-10 -mx-4 border-t-2 border-line bg-canvas px-4 py-3 sm:mx-0 sm:px-0 ${isSecondStep ? "animate-settle" : ""}`}
    >
      {notice && <div className="mb-3">{notice}</div>}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">{children}</div>
    </div>
  );
}

/** The same thing was saved somewhere else in the meantime. */
export function Outdated({ onReload }: { onReload: () => void }) {
  return (
    <Notice>
      <p>{m.edit_conflict()}</p>
      <Button look="secondary" className="mt-3" onClick={onReload}>
        {m.load_latest()}
      </Button>
    </Notice>
  );
}

type FooterProps = {
  saving: boolean;
  problem: string | null;
  conflict: boolean;
  /** Replaces what is in the form with what is saved now. */
  onReload: () => void;
  back: string;
  /** Lets go of what was typed. */
  onCancel?: () => void;
};

/** Save and cancel, and what to do when the same thing was edited somewhere else. */
export function FormFooter({ saving, problem, conflict, onReload, back, onCancel }: FooterProps) {
  const outdated = conflict && <Outdated onReload={onReload} />;
  return (
    <ActionBar notice={problem ? <Notice>{problem}</Notice> : outdated}>
      <Button type="submit" disabled={saving}>
        {saving ? m.saving() : conflict ? m.save_anyway() : m.save()}
      </Button>
      <Link to={back} onClick={onCancel} className={buttonStyle("secondary")}>
        {m.cancel()}
      </Link>
    </ActionBar>
  );
}
