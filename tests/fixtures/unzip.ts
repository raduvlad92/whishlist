import { crc32 } from "node:zlib";

/**
 * Reads a ZIP file the way other programs do: from the directory at its end. Throws if anything in
 * it contradicts itself.
 */
export function unzip(file: Buffer): Record<string, Buffer> {
  const end = file.subarray(-22);
  expectThat(end.readUInt32LE(0) === 0x06054b50, "it has an end");
  const count = end.readUInt16LE(10);
  let at = end.readUInt32LE(16);
  expectThat(at + end.readUInt32LE(12) === file.length - 22, "the directory comes last");
  const files: Record<string, Buffer> = {};
  for (let index = 0; index < count; index++) {
    expectThat(file.readUInt32LE(at) === 0x02014b50, "the directory has another file");
    const nameLength = file.readUInt16LE(at + 28);
    const name = file.subarray(at + 46, at + 46 + nameLength);
    const start = file.readUInt32LE(at + 42);
    expectThat(file.readUInt32LE(start) === 0x04034b50, "the file is where it should be");
    // Both places describe the file, and have to agree.
    expectThat(
      file.subarray(at + 6, at + 32).equals(file.subarray(start + 4, start + 30)),
      "both places agree",
    );
    expectThat(file.subarray(start + 30, start + 30 + nameLength).equals(name), "the same name");
    const content = start + 30 + nameLength;
    const bytes = file.subarray(content, content + file.readUInt32LE(at + 24));
    expectThat(crc32(bytes) === file.readUInt32LE(at + 16), "nothing was damaged");
    files[name.toString("utf8")] = bytes;
    at += 46 + nameLength;
  }
  return files;
}

function expectThat(isTrue: boolean, what: string): void {
  if (!isTrue) throw new Error(`Not a good ZIP file: ${what}`);
}
