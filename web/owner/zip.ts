/** A file inside a ZIP file. Folders are part of its name, with slashes. */
export type Entry = { name: string; content: Uint8Array<ArrayBuffer> };

const checksums = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

/** The CRC-32 by which programs notice that a file was damaged. */
function checksum(content: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of content) value = checksums[(value ^ byte) & 0xff]! ^ (value >>> 8);
  return ~value >>> 0;
}

/** Numbers one after the other, each with how many bytes it takes. The lowest byte comes first. */
function record(...fields: [value: number, bytes: 2 | 4][]): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(
    fields.flatMap(([value, bytes]) =>
      Array.from({ length: bytes }, (_, index) => (value >>> (8 * index)) & 0xff),
    ),
  );
}

/**
 * Puts files into one ZIP file. It does not make them smaller, because pictures can't be. Enough for
 * up to 65,535 files with 4 GB in all, which is far more than a browser could hold anyway.
 */
export function zip(entries: Entry[], now: Date): Blob {
  const files: BlobPart[] = [];
  const directory: BlobPart[] = [];
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  let position = 0;
  let directorySize = 0;
  for (const { name, content } of entries) {
    const encoded = new TextEncoder().encode(name);
    const about: Parameters<typeof record> = [
      [20, 2], // Any program can read it.
      [0x0800, 2], // The name is in UTF-8.
      [0, 2], // As it is, not compressed.
      [time, 2],
      [day, 2],
      [checksum(content), 4],
      [content.length, 4],
      [content.length, 4],
      [encoded.length, 2],
      [0, 2],
    ];
    const header = record([0x04034b50, 4], ...about);
    files.push(header, encoded, content);
    // Then come its comment, disk and attributes, none of which it has.
    const place = record(
      [0x02014b50, 4],
      [20, 2],
      ...about,
      [0, 2],
      [0, 2],
      [0, 2],
      [0, 4],
      [position, 4],
    );
    directory.push(place, encoded);
    position += header.length + encoded.length + content.length;
    directorySize += place.length + encoded.length;
  }
  const end = record(
    [0x06054b50, 4],
    [0, 2],
    [0, 2],
    [entries.length, 2],
    [entries.length, 2],
    [directorySize, 4],
    [position, 4],
    [0, 2],
  );
  return new Blob([...files, ...directory, end], { type: "application/zip" });
}
