/** What can be switched off for a while. docs/deployment.md says how and when. */
export const PAUSES = [
  /** For guests and organisers alike, such as while a backup is being restored. */
  "everything",
  /** Nobody can create another link. The ones that exist go on working. */
  "links",
  /** Nobody new can join. Whoever has an account can go on. */
  "accounts",
  /** Nobody can upload another picture. The ones that exist stay. */
  "pictures",
  /** Nobody gets anything from the pages of shops. Links to them go on working. */
  "shops",
  /** Nobody gets an email. Guests can still delete the address that they left. */
  "mail",
  /** No more ideas are translated. What was translated already stays. */
  "translations",
] as const;
export type Pause = (typeof PAUSES)[number];

/** Reads a setting such as "links, accounts". Whatever else it says has no effect. */
export function readPauses(setting = ""): Pause[] {
  const words = setting.split(/[\s,]+/);
  return PAUSES.filter((pause) => words.includes(pause));
}
