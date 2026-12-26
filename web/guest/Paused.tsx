import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { MessagePage } from "../ui/Page.tsx";

type Props = { title: string; announcement: string; onRetry: () => Promise<void> };

/** Everything is switched off for a while, see shared/pauses.ts. */
export function Paused({ onRetry, ...page }: Props) {
  return (
    <MessagePage {...page} heading={m.paused_title()} body={m.paused_body()}>
      <Button className="mt-4 mb-1" onClick={() => void onRetry()}>
        {m.try_again()}
      </Button>
    </MessagePage>
  );
}
