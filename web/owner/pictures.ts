import type { ErrorBody, PictureCode } from "../../shared/contracts.ts";
import { type Picture, PICTURES_PER_DAY, type PictureSize } from "../../shared/pictures.ts";
import { m } from "../paraglide/messages.js";
import { Explained } from "./refusals.ts";

export type GetToken = () => Promise<string | null>;
const signedIn = async (getToken: GetToken) => ({ Authorization: `Bearer ${await getToken()}` });

/** The addresses of files that this page has fetched already. Lasts until a reload. */
const files = new Map<string, string>();

export const fileOf = (pictureId: string, size: PictureSize) =>
  files.get(`${pictureId}/${size}`) ?? null;

/**
 * One of the organiser's own pictures, or null if that did not work. An image element can't fetch
 * it by itself, because it can't say who is signed in.
 */
export async function readPicture(
  pictureId: string,
  size: PictureSize,
  getToken: GetToken,
): Promise<Blob | null> {
  try {
    const headers = await signedIn(getToken);
    const response = await fetch(`/api/pictures/${pictureId}/${size}`, { headers });
    return response.ok ? await response.blob() : null;
  } catch {
    return null;
  }
}

/** Gets a picture ready to be shown, and says whether that worked. */
export async function fetchPicture(pictureId: string, size: PictureSize, getToken: GetToken) {
  const file = await readPicture(pictureId, size, getToken);
  if (file) files.set(`${pictureId}/${size}`, URL.createObjectURL(file));
  return file !== null;
}

/** The next person to sign in here must not see any of them. */
export function forgetPictures() {
  for (const url of files.values()) URL.revokeObjectURL(url);
  files.clear();
}

/** More than the large copy needs, and little enough to send on the road. */
const LONGEST_SIDE = 1600;

/**
 * Makes a small copy before anything leaves the device. It is a new picture, so the place where a
 * photo was taken stays behind. Fails if the browser can't show the file.
 */
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    // This turns photos that were taken sideways. Other ways to read a file may not.
    const image = new Image();
    image.src = url;
    await image.decode();
    const { naturalWidth, naturalHeight } = image;
    const scale = Math.min(1, LONGEST_SIDE / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(naturalHeight * scale));
    const paper = canvas.getContext("2d")!;
    // Whatever is transparent would turn black.
    paper.fillStyle = "white";
    paper.fillRect(0, 0, canvas.width, canvas.height);
    paper.imageSmoothingQuality = "high";
    paper.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error())), "image/jpeg", 0.88),
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Sends a picture to our server. Whatever goes wrong comes with words that say what to do. */
export async function upload(
  file: File,
  getToken: GetToken,
  signal: AbortSignal,
): Promise<Picture> {
  const copy = await shrink(file).catch(() => null);
  if (!copy) throw new Explained(m.picture_unusable());
  let code: string | undefined;
  try {
    const response = await fetch("/api/pictures", {
      method: "POST",
      headers: { ...(await signedIn(getToken)), "Content-Type": copy.type, "X-Wishlist": "1" },
      body: copy,
      signal,
    });
    const reply = await response.json();
    if (response.ok) return reply as Picture;
    ({ code } = (reply as ErrorBody).error);
  } catch {
    // No connection, or an answer that is not from us.
  }
  throw new Explained(problems[code as PictureCode]?.() ?? m.picture_failed());
}

const problems: Partial<Record<PictureCode, () => string>> = {
  not_a_picture: m.picture_unusable,
  too_many_pictures: () => m.picture_too_many({ count: PICTURES_PER_DAY }),
  pictures_paused: m.picture_paused,
};
