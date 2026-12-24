import "server-only";
import { and, eq, gt, ne, sql } from "drizzle-orm";
import { sendNotification, WebPushError } from "web-push";
import { db } from "@/db";
import { pushSubscriptions, sessions } from "@/db/schema";
import { env } from "./env";
import type { PushMessage, Subscription } from "./push-rules";

// Null when the keys aren't set: the rest of the app works without them.
export const pushPublicKey = env.VAPID_PRIVATE_KEY ? (env.VAPID_PUBLIC_KEY ?? null) : null;

export async function saveSubscription(sessionId: string, { endpoint, keys }: Subscription) {
  const values = { endpoint, p256dh: keys.p256dh, auth: keys.auth };
  await db.transaction(async tx => {
    // The same device in an older session: somebody signed out without telling us, or signed in twice.
    await tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), ne(pushSubscriptions.sessionId, sessionId)));
    await tx
      .insert(pushSubscriptions)
      .values({ sessionId, ...values })
      .onConflictDoUpdate({ target: pushSubscriptions.sessionId, set: values });
  });
}

export async function deleteSubscription(sessionId: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.sessionId, sessionId));
}

export async function getSubscribedEndpoint(sessionId: string): Promise<string | null> {
  const [row] = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.sessionId, sessionId));
  return row?.endpoint ?? null;
}

// Sends to all devices of a person, or only to one session. The answer is how many devices took it.
export async function sendPush(to: { userId: string } | { sessionId: string }, message: PushMessage): Promise<number> {
  if (!pushPublicKey || !env.VAPID_PRIVATE_KEY) return 0;
  const vapidDetails = {
    // Whom a push service can contact about us. It has to be a public address.
    subject: env.BETTER_AUTH_URL.startsWith("https://") ? env.BETTER_AUTH_URL : "https://example.com",
    publicKey: pushPublicKey,
    privateKey: env.VAPID_PRIVATE_KEY,
  };
  const devices = await db
    .select({ endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth })
    .from(pushSubscriptions)
    .innerJoin(sessions, eq(sessions.id, pushSubscriptions.sessionId))
    // A session that ran out is signed out, even if its row is still there.
    .where(and("userId" in to ? eq(sessions.userId, to.userId) : eq(sessions.id, to.sessionId), gt(sessions.expiresAt, sql`now()`)));

  const results = await Promise.all(
    devices.map(async ({ endpoint, p256dh, auth }) => {
      try {
        // A phone that is off gets it later, but not after half a day: "tomorrow" would be wrong by then.
        const options = { vapidDetails, TTL: 12 * 60 * 60, timeout: 10_000 };
        await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), options);
        return true;
      } catch (error) {
        const status = error instanceof WebPushError ? error.statusCode : null;
        // Gone for good: notifications were turned off in the browser, or the app was removed.
        if (status === 404 || status === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
        } else {
          // Without the address: whoever has it knows the device.
          console.error("A push notification failed", new URL(endpoint).hostname, status ?? "no answer");
        }
        return false;
      }
    }),
  );
  return results.filter(Boolean).length;
}
