import type { OfferView } from "../../shared/contracts.ts";
import type { PublicKind } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Button, buttonStyle, Words } from "../ui/Button.tsx";
import { Ask } from "../ui/Question.tsx";
import { ShopLink } from "../ui/Shops.tsx";
import { chooseText } from "../ui/words.ts";
import { wordsFor } from "./words.ts";

type Props = {
  kind: PublicKind;
  /** The gift they were about to look at. */
  name: string;
  offer: OfferView;
  busy: boolean;
  onReserve: () => void;
  /** They went to the shop, or changed their mind about it. */
  onLeave: () => void;
};

/** Asks a guest whether to reserve a gift before they go and look at it in a shop. */
export function BeforeYouGo({ kind, name, offer, busy, onReserve, onLeave }: Props) {
  return (
    <Ask
      question={m.reserve_first({ option: name })}
      consequence={m.reserve_first_reason()}
      onCancel={onLeave}
    >
      <Button disabled={busy} onClick={onReserve}>
        <Words isBusy={busy} busy={m.choosing()}>{chooseText(kind)}</Words>
      </Button>
      <ShopLink href={offer.url} className={buttonStyle("secondary")} onClick={onLeave}>
        {wordsFor(kind).justLooking}
      </ShopLink>
      <Button look="plain" disabled={busy} onClick={onLeave}>
        {m.cancel()}
      </Button>
    </Ask>
  );
}
