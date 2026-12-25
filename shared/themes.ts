/** How a list looks to everyone who opens a link. The colours are in web/styles.css. */
export const THEMES = ["calm", "warm", "bright"] as const;
export type Theme = (typeof THEMES)[number];

/** What a list has until its organiser chooses, and what our own pages always have. */
export const DEFAULT_THEME: Theme = "calm";
