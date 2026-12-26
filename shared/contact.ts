/**
 * Whoever runs the app, as the law wants it on the page about privacy. Not part of the code,
 * because it is somebody's address. docs/deployment.md says where it comes from. Until there is
 * one, nothing leads to that page, and it does not exist.
 */
export type Contact = {
  name: string;
  /** With line breaks. */
  address: string;
  email: string;
};

export function readContact(text: string | undefined): Contact | null {
  if (!text) return null;
  const { name, address, email } = JSON.parse(text) as Partial<Contact>;
  if (!name || !address || !email?.includes("@")) {
    throw new Error("The contact needs a name, an address and an email address.");
  }
  return { name, address, email };
}
