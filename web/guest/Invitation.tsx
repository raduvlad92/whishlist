import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";

/** Only for guests who already have a gift. Before that, it would be in the way. */
export function Invitation() {
  return (
    <p className="mt-10 flex flex-wrap items-center gap-x-1 border-t border-line pt-4 text-muted">
      {m.own_list_question()}
      <a href="/" className={buttonStyle("quiet", "underline")}>
        {m.start_your_own()}
      </a>
    </p>
  );
}
