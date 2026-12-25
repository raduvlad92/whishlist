import type { OfferView } from "../../shared/contracts.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle } from "../ui/Button.tsx";
import { Ask } from "../ui/Question.tsx";
import { ShopLink } from "../ui/Shops.tsx";

type Props = {
  /** The gift they were about to look at. */
  name: string;
  offer: OfferView;
  busy: boolean;
  onReserve: () => void;
  onLeave: () => void;
};

/** Asks a guest whether to reserve a gift before they go and look at it in a shop. */
export function BeforeYouGo({ name, offer, busy, onReserve, onLeave }: Props) {
  return (
    <Ask question={m.reserve_first({ option: name })} consequence={m.reserve_first_reason()}>
      <Button disabled={busy} onClick={onReserve}>
        {busy ? m.choosing() : m.choose()}
      </Button>
      <ShopLink href={offer.url} className={buttonStyle("secondary")} onClick={onLeave}>
        {m.just_looking()}
      </ShopLink>
    </Ask>
  );
}
