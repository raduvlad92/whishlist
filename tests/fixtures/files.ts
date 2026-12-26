import { crc32, deflateSync } from "node:zlib";

const ascii = (text: string) => new TextEncoder().encode(text);

/** A plain blue picture, with something in it that says who took it. */
export function pngFile(width: number, height: number): Uint8Array<ArrayBuffer> {
  const chunk = (name: string, data: Uint8Array) => {
    const body = Buffer.concat([ascii(name), data]);
    const result = Buffer.alloc(body.length + 8);
    result.writeUInt32BE(data.length, 0);
    result.set(body, 4);
    result.writeUInt32BE(crc32(body), body.length + 4);
    return result;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  // Eight bits for each of three colours.
  header.set([8, 2], 8);
  // Each row starts with a byte that says it is not compressed any further.
  const row = Buffer.alloc(1 + width * 3, Buffer.from([40, 90, 200]));
  row.copyWithin(1, 0);
  row[0] = 0;
  const rows = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk("IHDR", header),
      chunk("tEXt", ascii("Author\0Maria Rossi")),
      chunk("IDAT", deflateSync(rows)),
      chunk("IEND", new Uint8Array()),
    ]),
  );
}

/** The same photo, with a note in it that says the camera was held sideways. */
export function turnedJpeg(jpeg: Buffer): Buffer {
  const directory = [0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  const note = Buffer.from([...ascii("Exif\0\0MM"), 0, 42, 0, 0, 0, 8, ...directory]);
  const start = jpeg.subarray(0, 2);
  return Buffer.concat([
    start,
    Buffer.from([0xff, 0xe1, 0, note.length + 2]),
    note,
    jpeg.subarray(2),
  ]);
}

/** A file with these parts, whatever is in them. */
export function webpFile(parts: [name: string, data: number[] | string][]) {
  const body = parts.flatMap(([name, content]) => {
    const data = typeof content === "string" ? [...ascii(content)] : content;
    return [...ascii(name), ...uint32(data.length), ...data, ...(data.length % 2 ? [0] : [])];
  });
  return new Uint8Array([...ascii("RIFF"), ...uint32(body.length + 4), ...ascii("WEBP"), ...body]);
}
const uint32 = (value: number) => [0, 8, 16, 24].map((shift) => (value >>> shift) & 0xff);
