/**
 * Lets the guest page recognise an organiser, so that it can warn them before showing what is
 * covered on their own list. The cookie behind this is out of reach for scripts, and all we get
 * is a digest to register. If any of it fails, they only miss the warning, so nothing waits for it.
 */
const request = (method: "POST" | "DELETE") =>
  fetch("/api/owner/session", { method, headers: { "X-Wishlist": "1" } });

export async function recogniseBrowser(register: (digest: string) => Promise<unknown>) {
  try {
    const response = await request("POST");
    if (response.ok) await register(((await response.json()) as { digest: string }).digest);
  } catch {
    // Tried again the next time the app opens.
  }
}

export async function forgetBrowser() {
  try {
    await request("DELETE");
  } catch {
    // Signing out must work without a connection too.
  }
}
