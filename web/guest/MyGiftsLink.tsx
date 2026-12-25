import { m } from "../paraglide/messages.js";
import { buttonStyle } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";

export function MyGiftsLink() {
  return (
    <a href="/my-gifts" className={buttonStyle("quiet", "-ml-2")}>
      {m.my_gifts()}
      <Icon name="next" className="size-4" />
    </a>
  );
}
