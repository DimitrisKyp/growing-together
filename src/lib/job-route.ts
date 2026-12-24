import "server-only";
import { sendEmail } from "./email";
import { env } from "./env";
import { hasJobSecret } from "./job-secret";
import { countJobAlert } from "./limits";

type JobResult = Record<string, number | boolean> & { failed: number; late?: number };

// What every scheduled job has in common: only our scheduler may start it, and somebody hears about it when it goes wrong.
export async function runJob(request: Request, name: string, job: () => Promise<JobResult>): Promise<Response> {
  if (!env.CRON_SECRET) return new Response(null, { status: 404 });
  if (!hasJobSecret(request.headers.get("authorization"), env.CRON_SECRET)) return new Response(null, { status: 401 });
  try {
    const result = await job();
    if (result.failed > 0 || result.late) await alert(name, JSON.stringify(result));
    // Only counts: the scheduler keeps the answers in a log.
    return Response.json(result);
  } catch (error) {
    // The first line only, because the rest can contain values from the database.
    const reason = error instanceof Error ? error.message.split("\n")[0] : typeof error;
    console.error(`The ${name} job crashed`, reason);
    await alert(name, "It crashed. The reason is in the server's log.");
    return Response.json({ crashed: true }, { status: 500 });
  }
}

async function alert(name: string, details: string) {
  if (!env.ALERT_EMAIL) return;
  try {
    // One email a day per job, not one an hour. When the database is what broke, it can't count, and every one is sent.
    const { allowed } = await countJobAlert(name).catch(() => ({ allowed: true }));
    if (!allowed) return;
    const text = `The ${name} job had a problem.\n\n${details}\n\n"failed" are things that went wrong and will be tried again. "late" are events that should have been deleted hours ago, which means that the job didn't run for a while.`;
    await sendEmail({ to: env.ALERT_EMAIL, subject: `Growing Together: the ${name} job needs a look`, text });
  } catch {
    console.error(`Sending an alert about the ${name} job failed`);
  }
}
