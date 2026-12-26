/**
 * Removes everything from a WebP file that is not the picture itself. Cloudflare drops nearly all
 * of it, but always leaves in who holds the copyright, which cameras fill in with their owner's
 * name. See https://developers.google.com/speed/webp/docs/riff_container.
 */

const HEADER = 12;
const CHUNK_HEADER = 8;
const KEPT = new Set(["VP8 ", "VP8L", "ALPH", "VP8X"]);
/** In the flags of the VP8X chunk. The others announce the parts that we remove. */
const HAS_ALPHA = 0x10;

export function withoutMetadata(file: Uint8Array): Uint8Array<ArrayBuffer> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const nameAt = (at: number) => String.fromCharCode(...file.subarray(at, at + 4));
  if (file.length < HEADER || nameAt(0) !== "RIFF" || nameAt(8) !== "WEBP") throw broken();

  const result = new Uint8Array(file.length);
  result.set(file.subarray(0, HEADER));
  let length = HEADER;
  let hasPicture = false;
  for (let at = HEADER; at < file.length;) {
    if (at + CHUNK_HEADER > file.length) throw broken();
    const name = nameAt(at);
    const size = view.getUint32(at + 4, true);
    // Every part has an even length, with a byte that means nothing if it needs one.
    const end = at + CHUNK_HEADER + size + (size % 2);
    if (end > file.length) throw broken();
    if (KEPT.has(name)) {
      result.set(file.subarray(at, end), length);
      if (name === "VP8X") result[length + CHUNK_HEADER]! &= HAS_ALPHA;
      if (name === "VP8 " || name === "VP8L") hasPicture = true;
      length += end - at;
    }
    at = end;
  }
  if (!hasPicture) throw broken();
  new DataView(result.buffer).setUint32(4, length - 8, true);
  return result.slice(0, length);
}

const broken = () => new Error("Not a WebP file");
