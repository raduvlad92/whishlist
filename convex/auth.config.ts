import type { AuthConfig } from "convex/server";
import { authProviders } from "../shared/authProviders.ts";

export default { providers: authProviders(process.env) } satisfies AuthConfig;
