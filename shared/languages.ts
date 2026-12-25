/** The languages of everything we say ourselves. What people write is never translated. */
export const LANGUAGES = ["en", "de", "it", "ro"] as const;
export type Language = (typeof LANGUAGES)[number];
