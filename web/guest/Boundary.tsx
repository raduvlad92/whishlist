import { Component, type ReactNode } from "react";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { MessagePage } from "../ui/Page.tsx";

/**
 * Takes the place of a page that could not be drawn. That is always a mistake of ours, and without
 * this, React would leave nothing but white.
 */
export class Boundary extends Component<{ children: ReactNode }, { isBroken: boolean }> {
  override state = { isBroken: false };
  static getDerivedStateFromError = () => ({ isBroken: true });

  override render() {
    if (!this.state.isBroken) return this.props.children;
    const title = m.broken_title();
    return (
      <MessagePage title={title} heading={title} body={m.broken_body()}>
        <Button className="mt-4 mb-1" onClick={() => location.reload()}>
          {m.broken_reload()}
        </Button>
      </MessagePage>
    );
  }
}
