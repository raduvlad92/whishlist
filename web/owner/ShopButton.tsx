import { useState } from "react";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { shopButton } from "./openPage.ts";
import { explain } from "./refusals.ts";
import { Notice } from "./Screen.tsx";

/** A button for the browser, which brings the page of a shop that doesn't let us read it. */
export function ShopButton() {
  const code = shopButton(location.origin);
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function copy() {
    setProblem(null);
    try {
      await navigator.clipboard.writeText(code);
      setStatus(m.shop_button_copied());
    } catch (error) {
      setStatus("");
      setProblem(explain(error));
    }
  }
  return (
    <section aria-labelledby="shop-button" className="mt-6 rounded-md bg-surface p-5 shadow-sheet">
      <h2 id="shop-button" className="text-xl font-extrabold">
        {m.shop_button_title()}
      </h2>
      <p className="mt-1">{m.shop_button_body()}</p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <a
          // React refuses to write such an address, because a stranger could have made it up.
          ref={(link) => link?.setAttribute("href", code)}
          className={buttonStyle("secondary", "cursor-grab")}
          onClick={(event) => {
            event.preventDefault();
            setStatus(m.shop_button_drag());
          }}
        >
          {m.shop_button_name()}
        </a>
        <Button look="quiet" className="-ml-2" onClick={() => void copy()}>
          <Icon name="copy" />
          {m.shop_button_copy()}
        </Button>
      </div>
      <p role="status" className="font-medium not-empty:mt-3">
        {status}
      </p>
      {problem && <Notice>{problem}</Notice>}
    </section>
  );
}
