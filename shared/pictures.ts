/**
 * Pictures that organisers upload. The file itself is never kept: the Worker makes small copies of
 * it, which say nothing about where, when or with what it was taken. See worker/pictures.ts.
 */
export const PICTURE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_PICTURE_BYTES = 5 * 1024 * 1024;
/** 16 megapixels. Cameras count generously, and call 4,624 by 3,472 pixels that as well. */
export const MAX_PICTURE_AREA = 16 * 1024 * 1024;
/** For one account. Every picture costs us something, even if nobody ever sees it. */
export const PICTURES_PER_DAY = 100;

/** How long and how wide the copies are at most, in pixels. */
export const PICTURE_SIZES = { large: 960, small: 240 } as const;
export type PictureSize = keyof typeof PICTURE_SIZES;
export const isPictureSize = (size: string): size is PictureSize =>
  Object.hasOwn(PICTURE_SIZES, size);

/** The measurements are those of the large copy, so that pages can leave room for it. */
export type Picture = { id: string; width: number; height: number };
