/** Hands a file to the browser, which saves it among the downloads. */
export function download(file: Blob, name: string): void {
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Not at once, because the browser reads it only after this function is done.
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}
