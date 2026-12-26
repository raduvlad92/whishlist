/** What a guest can report about a list. Ticking one of these is all they can tell us. */
export const REPORT_REASONS = ["shop_link", "content", "private"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
