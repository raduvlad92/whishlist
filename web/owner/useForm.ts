import { type FormEvent, useLayoutEffect, useRef, useState } from "react";
import { explain, refusalOf } from "./refusals.ts";

/**
 * What every editing form does around saving. `save` only runs once the form has no errors. It
 * answers `false` if the server found one more, and otherwise leaves the page.
 */
export function useForm(valid: boolean, save: () => Promise<void | false>) {
  const form = useRef<HTMLFormElement>(null);
  const [attempts, setAttempts] = useState(0);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);

  // Runs once the messages are on the page, because they mark the fields that need attention.
  useLayoutEffect(() => {
    if (attempts > 0) form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [attempts]);

  async function run() {
    setSaving(true);
    setProblem(null);
    try {
      if ((await save()) === false) setSaving(false);
    } catch (error) {
      const isConflict = refusalOf(error) === "conflict";
      setConflict(isConflict);
      if (!isConflict) setProblem(explain(error));
      setSaving(false);
    }
  }

  return {
    form,
    showErrors: attempts > 0,
    saving,
    problem,
    conflict,
    dismissConflict: () => setConflict(false),
    run,
    submit: (event: FormEvent) => {
      event.preventDefault();
      setAttempts((count) => count + 1);
      if (valid) void run();
    },
  };
}
