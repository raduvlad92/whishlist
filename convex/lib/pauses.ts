import { type Pause, readPauses } from "../../shared/pauses.ts";
import { env } from "../_generated/server";

/**
 * A setting of the deployment and not a row in a table. Restoring a backup replaces the tables,
 * and that is exactly when everything has to stay switched off.
 */
export const allPauses = (): Pause[] => readPauses(env.PAUSED);
export const isPaused = (pause: Pause): boolean => allPauses().includes(pause);
