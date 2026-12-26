import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// While most of Europe sleeps.
crons.daily("retention", { hourUTC: 2, minuteUTC: 17 }, internal.jobs.retention.start);

export default crons;
