/** The languages of everything we say ourselves. What people write is never translated. */
export const LANGUAGES = ["en", "de", "it", "ro"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The parameter of a link that says in which language chats show it, see worker/preview.ts. */
export const LANGUAGE_IN_LINK = "l";
