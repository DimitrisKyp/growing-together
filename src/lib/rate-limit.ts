// Limits how often someone can try to sign in, sign up or have an email sent.
// The counts are in Postgres because Vercel runs several copies of the app, each with its own memory.
import { createHmac } from "node:crypto";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { inArray, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import * as schema from "@/db/schema";

type Database = NodePgDatabase<typeof schema>;
type Rule = { by: "ip" | "ip+email" | "email"; max: number; seconds: number };

const MINUTE = 60;
const HOUR = 60 * MINUTE;

const EMAIL_RULES: Rule[] = [
  { by: "ip", max: 10, seconds: HOUR },
  { by: "email", max: 3, seconds: HOUR },
];

// By Better Auth endpoint. Rules run in order and stop at the first one that is exceeded, so somebody who
// is already blocked by IP can't keep adding to another person's email count.
export const RATE_LIMITS: Record<string, Rule[]> = {
  "/sign-in/email": [
    { by: "ip", max: 30, seconds: 10 * MINUTE },
    { by: "ip+email", max: 10, seconds: 15 * MINUTE },
    // Much higher than the rule above: one attacker is stopped there first, and can't lock the owner out.
    { by: "email", max: 100, seconds: HOUR },
  ],
  // Only starts the trip to Google, which has its own protection against guessing.
  "/sign-in/social": [{ by: "ip", max: 30, seconds: 10 * MINUTE }],
  "/sign-up/email": EMAIL_RULES,
  "/request-password-reset": EMAIL_RULES,
  "/send-verification-email": EMAIL_RULES,
  "/reset-password": [{ by: "ip", max: 10, seconds: 10 * MINUTE }],
};

// Every invitation sends an email to somebody who didn't ask for it.
const INVITATION_RULES = {
  bySender: { max: 10, seconds: 24 * HOUR },
  // From all senders together, so a group can't flood one person.
  toAddress: { max: 3, seconds: 24 * HOUR },
};

// A plain hash could be reversed by hashing every possible IP address; this one also needs the secret.
const hashKey = (secret: string, parts: string[]) =>
  createHmac("sha256", secret)
    .update(JSON.stringify(["rate-limit", ...parts]))
    .digest("base64url");

export async function countInvitation(db: Database, secret: string, userId: string, email: string) {
  const sender = await countAttempt(db, hashKey(secret, ["invitation", "sender", userId]), INVITATION_RULES.bySender);
  if (!sender.allowed) return sender;
  return countAttempt(db, hashKey(secret, ["invitation", "address", email]), INVITATION_RULES.toAddress);
}

// How often one person sends invitations to events, with up to 50 people each time.
export const countEventInvitation = (db: Database, secret: string, userId: string) =>
  countAttempt(db, hashKey(secret, ["event-invitation", "sender", userId]), { max: 30, seconds: 24 * HOUR });

export const countJobAlert = (db: Database, secret: string, job: string) =>
  countAttempt(db, hashKey(secret, ["job-alert", job]), { max: 1, seconds: 24 * HOUR });

// Changes that send a notification to somebody, such as a new date.
export const countEventChange = (db: Database, secret: string, userId: string) =>
  countAttempt(db, hashKey(secret, ["event-change", userId]), { max: 30, seconds: 24 * HOUR });

// How many messages about them one person gets, from all senders together. The sender isn't told when it is too many:
// the invitation is still on the other person's home page.
export const countEventInvitationMessage = (db: Database, secret: string, userId: string) =>
  countAttempt(db, hashKey(secret, ["event-invitation", "receiver", userId]), { max: 10, seconds: 24 * HOUR });

export const countTestPush = (db: Database, secret: string, userId: string) =>
  countAttempt(db, hashKey(secret, ["test-push", userId]), { max: 10, seconds: HOUR });

// Counts one attempt and says whether it is allowed. It is a single statement, so Postgres makes simultaneous
// attempts wait for each other: reading first and writing later would let them all through together.
export async function countAttempt(db: Database, key: string, { max, seconds }: Pick<Rule, "max" | "seconds">) {
  const { rateLimits } = schema;
  const expired = sql`${rateLimits.expiresAt} <= now()`;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, expiresAt: sql`now() + make_interval(secs => ${seconds})` })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
        expiresAt: sql`case when ${expired} then excluded.expires_at else ${rateLimits.expiresAt} end`,
      },
    })
    .returning({
      count: rateLimits.count,
      retryAfter: sql<number>`greatest(1, ceil(extract(epoch from ${rateLimits.expiresAt} - now())))::int`,
    });
  return { allowed: row.count <= max, isNew: row.count === 1, retryAfter: row.retryAfter };
}

// Skips rows another request is using, so clean-ups never wait for, or block, a sign-in.
export async function deleteExpired(db: Database) {
  const { rateLimits } = schema;
  const expired = db
    .select({ key: rateLimits.key })
    .from(rateLimits)
    .where(lt(rateLimits.expiresAt, sql`now()`))
    .limit(100)
    .for("update", { skipLocked: true });
  await db.delete(rateLimits).where(inArray(rateLimits.key, expired));
}

// A Better Auth "before" hook. It runs for our Server Actions (auth.api) and for direct requests to /api/auth,
// so calling the endpoints without our forms doesn't avoid the limits.
export function rateLimitHook(db: Database, secret: string) {
  return createAuthMiddleware(async ctx => {
    const rules = Object.hasOwn(RATE_LIMITS, ctx.path) ? RATE_LIMITS[ctx.path] : [];
    if (rules.length === 0) return;

    // Vercel sets x-forwarded-for itself, so visitors can't fake it. Putting a proxy in front would change that.
    const ip = ctx.headers ? getIP(ctx.headers, ctx.context.options) : null;
    // Not validated yet: a direct request can contain anything.
    const rawEmail: unknown = ctx.body?.email;
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : null;

    for (const rule of rules) {
      if (rule.by === "ip" && !ip) continue;
      if (rule.by !== "ip" && !email) continue;
      const subject = { ip: [ip], "ip+email": [ip, email], email: [email] }[rule.by].map(part => part ?? "unknown");

      const { allowed, isNew, retryAfter } = await countAttempt(db, hashKey(secret, [ctx.path, rule.by, ...subject]), rule);
      if (isNew) {
        const cleanUp = deleteExpired(db).catch(() => console.error("Deleting expired rate limits failed"));
        await ctx.context.runInBackgroundOrAwait(cleanUp);
      }
      if (!allowed) {
        throw new APIError(
          "TOO_MANY_REQUESTS",
          { code: "TOO_MANY_ATTEMPTS", message: "Too many attempts", retryAfter },
          { "Retry-After": String(retryAfter) },
        );
      }
    }
  });
}
