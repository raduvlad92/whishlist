import { Component, type ReactNode } from "react";
import { m } from "../paraglide/messages.js";
import { Button } from "../ui/Button.tsx";
import { refusalOf } from "./refusals.ts";
import { Screen } from "./Screen.tsx";

type State = { problem: "paused" | "broken" | null };

/**
 * Takes the place of a page that could not be shown, such as one that was still open when its
 * account was deleted in another tab. Without this, React would leave nothing but white.
 */
export class Boundary extends Component<{ children: ReactNode }, State> {
  override state: State = { problem: null };
  static getDerivedStateFromError = (error: unknown): State => ({
    problem: refusalOf(error) === "paused" ? "paused" : "broken",
  });

  override render() {
    switch (this.state.problem) {
      case null:
        return this.props.children;
      case "paused":
        return (
          <Screen title={m.paused_title()} intro={m.paused_body()}>
            {/* Without loading the page again, because that would lose what is in a form. */}
            <Button className="mt-6" onClick={() => this.setState({ problem: null })}>
              {m.try_again()}
            </Button>
          </Screen>
        );
      case "broken":
        return (
          <Screen title={m.broken_title()} intro={m.broken_body()}>
            <Button className="mt-6" onClick={() => location.reload()}>
              {m.broken_reload()}
            </Button>
          </Screen>
        );
    }
  }
}
