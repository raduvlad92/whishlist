// Asks for the list while the app is still on its way, which on a slow phone shows it half a second
// earlier. web/guest/api.ts takes over the answer. This has to be part of the page, because a file
// of its own would arrive as late as the app. After a change, worker/policy.ts needs its new hash.
(() => {
  const [, page, publicId] = location.pathname.split("/");
  if (page !== "g") return;
  const secret = location.hash.slice(1);
  const path = secret ? "/api/guest/exchange" : `/api/guest/lists/${publicId}`;
  const body = secret ? JSON.stringify({ publicId, secret }) : undefined;
  const response = fetch(path, {
    method: body ? "POST" : "GET",
    headers: body ? { "Content-Type": "application/json", "X-Wishlist": "1" } : {},
    body,
    signal: AbortSignal.timeout(20_000),
  });
  // The app deals with a failure as soon as it is here.
  response.catch(() => {});
  window.early = { path, body, response };
})();
