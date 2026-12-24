import { runEventJob } from "@/lib/event-job";
import { runJob } from "@/lib/job-route";

export const maxDuration = 60;

// Called every hour by Supabase Cron (see README.md). POST, because it does something: a link or a prefetch can't start it.
export const POST = (request: Request) => runJob(request, "events", () => runEventJob());
