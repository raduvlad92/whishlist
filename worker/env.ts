export type Env = {
  ASSETS: { fetch(request: Request | URL): Promise<Response> };
  /** Where Convex serves its HTTP actions. */
  CONVEX_SITE_URL: string;
  SERVICE_KEY_ID: string;
  SERVICE_KEY_SECRET: string;
};
