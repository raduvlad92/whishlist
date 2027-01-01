/**
 * Reads what came with a request or an answer, and stops as soon as it is more than we accept. Null
 * if so. It can say how long it is, but that can be missing or wrong.
 */
export async function readBytes(
  request: Request | Response,
  most: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (Number(request.headers.get("Content-Length")) > most) return null;
  const parts: Uint8Array[] = [];
  let length = 0;
  for await (const part of (request.body as AsyncIterable<Uint8Array> | null) ?? []) {
    length += part.length;
    if (length > most) return null;
    parts.push(part);
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}
