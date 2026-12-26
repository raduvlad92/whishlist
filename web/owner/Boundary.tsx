import { Component, type ReactNode } from "react";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { Screen } from "./Screen.tsx";

/**
 * Takes the place of a page that could not be shown, such as one that was still open when its
 * account was deleted in another tab. Without this, React would leave nothing but white.
 */
export class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });

  override render() {
    if (!this.state.broken) return this.props.children;
    return (
      <Screen title={m.broken_title()} intro={m.broken_body()}>
        <Button className="mt-6" onClick={() => location.reload()}>
          {m.broken_reload()}
        </Button>
      </Screen>
    );
  }
}
