import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// While most of Europe sleeps.
crons.daily("retention", { hourUTC: 2, minuteUTC: 17 }, internal.jobs.retention.start);
crons.daily("deletion", { hourUTC: 2, minuteUTC: 47 }, internal.jobs.deletion.resume);
crons.daily("consistency", { hourUTC: 3, minuteUTC: 17 }, internal.jobs.consistency.start);
crons.daily("figures", { hourUTC: 3, minuteUTC: 47 }, internal.jobs.figures.start);
// Lookups start each other. This is for those that lost their turn, such as in a restored backup.
crons.interval("lookups", { hours: 1 }, internal.jobs.lookups.dispatch);

export default crons;
