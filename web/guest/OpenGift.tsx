import { useLayoutEffect, useRef, useState } from "react";
import type { RecoverRequest } from "../../shared/contracts.ts";
import { showReference } from "../../shared/mail.ts";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { MessagePage } from "../ui/Page.tsx";
import { recover } from "./api.ts";
import { MyGiftsLink } from "./MyGiftsLink.tsx";
import { NewLink } from "./NewLink.tsx";
import { useWrite } from "./useWrite.ts";

type Props = {
  secret: string;
  /** Only if the link came by email. */
  reference: string | null;
  onOpened: () => void;
};

/**
 * Where a private link leads. It works once, so it waits for a press. Mail programs open links to
 * check them, and would otherwise use it up.
 */
export function OpenGift({ secret, reference, onOpened }: Props) {
  const [refused, setRefused] = useState<"incomplete" | "ended" | null>(null);
  const [problem, setProblem] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (refused) heading.current?.focus();
  }, [refused]);

  const { pending, start, retry } = useWrite(
    (request: RecoverRequest) => recover(request),
    (result) => {
      if (result.ok) return onOpened();
      if (result.code === "temporary") return setProblem(m.open_gift_uncertain());
      if (result.code === "too_many") return setProblem(m.too_many());
      if (result.code === "paused") return setProblem(m.paused_body());
      // Loading the page again then shows whatever this browser has, or how to get a new link.
      history.replaceState(
        null,
        "",
        reference ? `#${showReference(reference)}` : location.pathname,
      );
      setRefused(result.code === "invalid" ? "incomplete" : "ended");
    },
  );

  if (refused === "ended" && reference) return <NewLink reference={reference} hasEnded />;
  if (refused) {
    const isEnded = refused === "ended";
    return (
      <MessagePage
        title={m.my_gifts()}
        headingRef={heading}
        heading={isEnded ? m.private_link_ended_title() : m.incomplete_title()}
        body={isEnded ? m.private_link_ended_body() : m.incomplete_body()}
      >
        <div className="mt-3">
          <MyGiftsLink />
        </div>
      </MessagePage>
    );
  }
  const isUncertain = pending?.phase === "uncertain";
  return (
    <MessagePage
      title={m.my_gifts()}
      announcement={problem}
      heading={m.open_gift_title()}
      body={m.open_gift_body()}
    >
      {problem && <p className="mt-3 font-medium">{problem}</p>}
      <Button
        className="mt-4 mb-1"
        busy={pending?.phase === "sending"}
        onClick={() => {
          setProblem("");
          void (isUncertain ? retry() : start({ secret }));
        }}
      >
        {isUncertain ? m.check_again() : m.open_gift()}
      </Button>
    </MessagePage>
  );
}
