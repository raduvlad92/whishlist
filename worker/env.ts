/** Cloudflare counts these per location, so they stop floods but are not exact. */
type RateLimit = { limit(options: { key: string }): Promise<{ success: boolean }> };

export type Env = {
  ASSETS: { fetch(request: Request | URL): Promise<Response> };
  /** Where signed-in organisers connect to Convex directly. */
  CONVEX_URL: string;
  /** Where Convex serves its HTTP actions. */
  CONVEX_SITE_URL: string;
  SERVICE_KEY_ID: string;
  SERVICE_KEY_SECRET: string;
  ADDRESS_LIMIT: RateLimit;
  WRITE_LIMIT: RateLimit;
};
