/**
 * What our emails to guests contain besides words: a private link, and a reference. The reference
 * says which gift somebody means. It opens nothing, so they may write it down anywhere.
 */

/** None of the letters that look like a digit, and no U. */
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const REFERENCE = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export const newReference = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => LETTERS[byte % 32]).join("");

/** Such as "K7Q4-2XMN". */
export const showReference = (reference: string) =>
  `${reference.slice(0, 4)}-${reference.slice(4)}`;

/** Understands what people type. Null if it can't be a reference. */
export function readReference(text: string): string | null {
  const plain = text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
  return REFERENCE.test(plain) ? plain : null;
}

/** The part of an address after "/my-gifts#", which browsers never send to anyone. */
export type GiftAddress = { secret: string | null; reference: string | null };

export function writeGiftAddress({ secret, reference }: GiftAddress): string {
  return [secret, reference && showReference(reference)].filter(Boolean).join(".");
}

export function readGiftAddress(text: string): GiftAddress {
  const [first = "", second = ""] = text.split(".");
  // Any other secret than that is one with something missing, and has to be called so.
  if (/^[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(first)) {
    return { secret: null, reference: readReference(first) };
  }
  return { secret: first || null, reference: readReference(second) };
}

/** Enough to recognise an address of one's own, such as "m…@example.com". */
export const maskAddress = (address: string) => address.replace(/^(.).*(?=@)/, "$1…");
