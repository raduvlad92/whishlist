/** Cloudflare counts these per location, so they stop floods but are not exact. */
type RateLimit = { limit(options: { key: string }): Promise<{ success: boolean }> };

type File = ReadableStream<Uint8Array>;
/** The parts we use of https://developers.cloudflare.com/images/optimization/transformations/bindings/. */
export type Images = {
  info(file: File): Promise<{ format: string; width?: number; height?: number }>;
  input(file: File): Input;
};
type Input = {
  transform(options: { width: number; height: number; fit: "scale-down" }): Input;
  output(options: {
    format: "image/webp";
    quality: number;
    /** False keeps only the first picture of an animation. */
    anim: false;
  }): Promise<{ response(): Response }>;
};

/** The part we use of https://developers.cloudflare.com/workers-ai/. */
export type Ai = { run(model: string, input: object): Promise<unknown> };

/** Files that nobody can reach except through this Worker. */
type Bucket = {
  get(name: string): Promise<{ body: File } | null>;
  put(name: string, file: Uint8Array<ArrayBuffer> | string): Promise<unknown>;
  delete(names: string[]): Promise<void>;
};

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
  PICTURE_LIMIT: RateLimit;
  IMAGES: Images;
  /** Translates ideas, see worker/translate.ts. Only there where the app is online. */
  AI: Ai;
  PICTURES: Bucket;
  /** See worker/backup.ts. */
  BACKUPS: Pick<Bucket, "put">;
  /** The files of every version of the app, see worker/releases.ts. */
  RELEASES: Pick<Bucket, "get">;
};
