/**
 * The languages of everything we say ourselves, and those that ideas are translated into. English
 * comes first, and the others in the order of what they call themselves.
 */
export const LANGUAGES = ["en", "de", "es", "fr", "it", "nl", "ro"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The parameter of a link that says in which language chats show it, see worker/preview.ts. */
export const LANGUAGE_IN_LINK = "l";

export const isLanguage = (text: unknown): text is Language =>
  (LANGUAGES as readonly unknown[]).includes(text);

/** The one that a browser prefers, from a header such as "de-AT,de;q=0.9,en;q=0.8". */
export function preferredLanguage(header = ""): Language | null {
  const wanted = header.split(",").map((part) => {
    const [tag = "", ...settings] = part.trim().toLowerCase().split(";");
    const weight = settings.map((setting) => /^\s*q=([\d.]+)$/.exec(setting)?.[1]).find(Boolean);
    return { language: tag.split("-")[0], weight: Number(weight ?? 1) };
  });
  const [first] = wanted
    .filter(({ language, weight }) => isLanguage(language) && weight > 0)
    .sort((a, b) => b.weight - a.weight);
  return (first?.language as Language | undefined) ?? null;
}
