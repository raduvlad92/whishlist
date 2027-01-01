import { servicePaths } from "../shared/contracts.ts";
import {
  MAX_PICTURE_AREA,
  MAX_PICTURE_BYTES,
  PICTURE_SIZES,
  PICTURE_TYPES,
  type PictureSize,
} from "../shared/pictures.ts";
import { USER_AGENT } from "../shared/robots.ts";
import { parseShopLink } from "../shared/shopLink.ts";
import { readBytes } from "./body.ts";
import { callConvex } from "./convex.ts";
import type { Env, Images } from "./env.ts";
import { withoutMetadata } from "./webp.ts";

/** The first bytes of what we accept. WebP has the length of the file between these two. */
const SIGNATURES: [at: number, bytes: number[]][][] = [
  [[0, [0xff, 0xd8, 0xff]]],
  [[0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]]],
  [
    [0, [0x52, 0x49, 0x46, 0x46]],
    [8, [0x57, 0x45, 0x42, 0x50]],
  ],
];
const looksRight = (file: Uint8Array) =>
  SIGNATURES.some((parts) =>
    parts.every(([at, bytes]) => bytes.every((byte, index) => file[at + index] === byte)),
  );

/** What the Images service answers if the file is to blame: too large, unknown or damaged. */
const FILE_ERRORS = new Set([9402, 9412, 9516, 9520]);

export type Refusal = "not_a_picture" | "too_big" | "temporary";
type Copies = Record<PictureSize, Uint8Array<ArrayBuffer>>;
export type Processed = { copies: Copies; width: number; height: number; bytes: number };

/** Reads the file that came with a request. Null if it is larger than we accept. */
export const readFile = (request: Request) => readBytes(request, MAX_PICTURE_BYTES);

/**
 * Makes the copies that we keep. They are new pictures, so whatever else was hidden in the file is
 * gone. A photo that was taken sideways comes out upright.
 */
export async function makeCopies(
  images: Images,
  file: Uint8Array<ArrayBuffer>,
): Promise<Processed | Refusal> {
  if (!looksRight(file)) return "not_a_picture";
  try {
    const { format, width = 0, height = 0 } = await images.info(streamOf(file));
    if (!(PICTURE_TYPES as readonly string[]).includes(format)) return "not_a_picture";
    if (width * height > MAX_PICTURE_AREA) return "too_big";
    const [large, small] = await Promise.all([
      shrink(images, file, PICTURE_SIZES.large),
      shrink(images, file, PICTURE_SIZES.small),
    ]);
    const size = await images.info(streamOf(large));
    return {
      copies: { large, small },
      width: size.width!,
      height: size.height!,
      bytes: large.length + small.length,
    };
  } catch (error) {
    const { code, name } = error as { code?: number; name?: string };
    if (code !== undefined && FILE_ERRORS.has(code)) return "not_a_picture";
    // 9422 means that this month's free allowance is used up.
    console.error(JSON.stringify({ event: "picture_failed", code, name }));
    return "temporary";
  }
}

async function shrink(images: Images, file: Uint8Array<ArrayBuffer>, side: number) {
  const copy = await images
    .input(streamOf(file))
    .transform({ width: side, height: side, fit: "scale-down" })
    .output({ format: "image/webp", quality: 80, anim: false });
  return withoutMetadata(new Uint8Array(await copy.response().arrayBuffer()));
}

const MOST_REDIRECTS = 3;

/**
 * Gets a picture from a shop, as anyone would. Null if there is none. Where it starts was checked
 * already. A redirect could lead anywhere, so each has to be a public address as well.
 */
export async function fetchFile(
  start: string,
  signal: AbortSignal,
): Promise<Uint8Array<ArrayBuffer> | null> {
  // Whatever else a shop has, such as AVIF, we could not use.
  const headers = { Accept: PICTURE_TYPES.join(", "), "User-Agent": USER_AGENT };
  let address = start;
  try {
    for (let redirects = 0; redirects <= MOST_REDIRECTS; redirects++) {
      const response = await fetch(address, { redirect: "manual", headers, signal });
      const { status } = response;
      const target = status >= 300 && status < 400 && response.headers.get("Location");
      if (!target) return response.ok ? await readBytes(response, MAX_PICTURE_BYTES) : null;
      await response.body?.cancel();
      const next = parseShopLink(new URL(target, address).href);
      if (!next) return null;
      address = next;
    }
  } catch {
    // It took too long, or there is nobody at this address.
  }
  return null;
}

const streamOf = (file: Uint8Array<ArrayBuffer>) => new Response(file).body!;

const fileName = (key: string, size: PictureSize) => `${key}/${size}`;
const allFiles = (key: string) =>
  (Object.keys(PICTURE_SIZES) as PictureSize[]).map((size) => fileName(key, size));

export async function store({ PICTURES }: Env, key: string, copies: Copies): Promise<void> {
  await Promise.all(
    (Object.keys(copies) as PictureSize[]).map((size) =>
      PICTURES.put(fileName(key, size), copies[size]),
    ),
  );
}

/** Null if there is no such file. */
export async function load({ PICTURES }: Env, key: string, size: PictureSize) {
  return (await PICTURES.get(fileName(key, size)))?.body ?? null;
}

const MAX_ROUNDS = 20;

/**
 * Deletes the files of pictures that nothing shows any more. Convex says which, and forgets each
 * only after hearing that its files are gone. If anything goes wrong, the next run starts over.
 */
export async function sweep(env: Env): Promise<void> {
  let gone: string[] = [];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    type Next = { pictures: { id: string; key: string }[] };
    const reply = await callConvex<Next>(env, servicePaths.sweepPictures, { gone });
    if (reply.status !== 200 || reply.body.pictures.length === 0) return;
    const { pictures } = reply.body;
    await env.PICTURES.delete(pictures.flatMap(({ key }) => allFiles(key)));
    gone = pictures.map(({ id }) => id);
  }
}
