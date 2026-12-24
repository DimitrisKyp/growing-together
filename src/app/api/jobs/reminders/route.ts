import { env } from "@/lib/env";
import { hasJobSecret } from "@/lib/job-secret";
import { sendReminders } from "@/lib/reminders";

export const maxDuration = 60;

// Called every hour by Supabase Cron (see README.md). POST, because it does something: a link or a prefetch can't start it.
export async function POST(request: Request) {
  if (!env.CRON_SECRET) return new Response(null, { status: 404 });
  if (!hasJobSecret(request.headers.get("authorization"), env.CRON_SECRET)) return new Response(null, { status: 401 });
  // Only counts: the scheduler keeps the answers in a log.
  return Response.json(await sendReminders());
}
