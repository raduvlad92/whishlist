import { readContact } from "../../shared/contact.ts";

/** Null as long as nobody has said who runs the app. */
export const contact = readContact(import.meta.env.VITE_CONTACT);
