import { isHeld } from "../../shared/commitments.ts";
import type { GuestWish, Receipt } from "../../shared/contracts.ts";
import type { Term } from "../../shared/kinds.ts";
import { m } from "../paraglide/messages.js";
import { Terms } from "../ui/Terms.tsx";

/**
 * A gift stays what its guest agreed to. If the organiser has written something else since, this
 * says so and leaves the decision to the guest.
 */
export function SinceThen({ receipt, wish }: { receipt: Receipt; wish: GuestWish }) {
  // An option that left this link says nothing about what the organiser wants now.
  const option = wish.options.find(({ id }) => id === receipt.optionId);
  const label = option?.label ?? receipt.optionLabel;
  const isSame =
    wish.title === receipt.wishTitle &&
    wish.kind === receipt.kind &&
    label === receipt.optionLabel &&
    asText(wish.terms) === asText(receipt.terms);
  if (isSame || !isHeld(receipt.state)) return null;
  return (
    <div className="mt-3 rounded-md border-2 border-edge bg-surface p-3">
      <p className="text-muted">{m.changed_since()}</p>
      <p className="mt-1 font-bold wrap-anywhere">
        {[wish.title, label].filter(Boolean).join(", ")}
      </p>
      <Terms terms={wish.terms} />
    </div>
  );
}

const asText = (terms: Term[]) => JSON.stringify(terms.map(({ name, text }) => [name, text]));
