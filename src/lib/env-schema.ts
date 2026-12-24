import { z } from "zod";

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgresql:// address" });

// An empty line, as in a copied .env.example, is the same as none.
const vapidKey = (length: number) =>
  z
    .string()
    .regex(new RegExp(`^([\\w-]{${length}})?$`), "must be a key from: npx web-push generate-vapid-keys")
    .transform(value => value || undefined)
    .optional();

const envSchema = z
  .object({
    DATABASE_URL: postgresUrl,

    // Signs session cookies and tokens. Anyone who has it can sign in as anybody.
    BETTER_AUTH_SECRET: z.string().min(32, "must be at least 32 characters (openssl rand -base64 32)"),
    // The address people open; links in emails point here.
    BETTER_AUTH_URL: z.url({ protocol: /^https?$/, error: "must be an http(s):// address" }),

    // "console" prints emails in the terminal, for this PC only. Production sends them with Resend.
    EMAIL_TRANSPORT: z.enum(["console", "resend"]),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().optional(),

    // Google sign-in. Without them the button is hidden and everything else works.
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),

    // Signs push notifications (npx web-push generate-vapid-keys). Without them, reminders go by email only.
    // Changing them later turns notifications off on every device.
    VAPID_PUBLIC_KEY: vapidKey(87),
    VAPID_PRIVATE_KEY: vapidKey(43),

    // Lets our scheduler, and nobody else, start the hourly jobs. Without it, they can't be started.
    CRON_SECRET: z
      .string()
      .regex(/^(.{32,})?$/, "must be at least 32 characters (openssl rand -base64 32)")
      .optional(),

    // Who hears about it when an hourly job fails. Without it, problems are only in the server's log.
    ALERT_EMAIL: z.union([z.literal(""), z.email("must be an email address")]).optional(),

    // Growing Together is invite-only: creating an account needs an invitation, unless this is "true".
    ALLOW_OPEN_SIGN_UP: z
      .enum(["true", "false"])
      .default("false")
      .transform(value => value === "true"),

    // Set by Vercel itself, in builds and on the live site.
    VERCEL: z.string().optional(),
  })
  .superRefine((env, context) => {
    if (env.EMAIL_TRANSPORT === "resend") {
      if (!env.RESEND_API_KEY) context.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "is required for resend" });
      if (!env.EMAIL_FROM) context.addIssue({ code: "custom", path: ["EMAIL_FROM"], message: "is required for resend" });
    }
    if (Boolean(env.GOOGLE_CLIENT_ID) !== Boolean(env.GOOGLE_CLIENT_SECRET)) {
      const missing = env.GOOGLE_CLIENT_ID ? "GOOGLE_CLIENT_SECRET" : "GOOGLE_CLIENT_ID";
      context.addIssue({ code: "custom", path: [missing], message: "is required for Google sign-in" });
    }
    if (Boolean(env.VAPID_PUBLIC_KEY) !== Boolean(env.VAPID_PRIVATE_KEY)) {
      const missing = env.VAPID_PUBLIC_KEY ? "VAPID_PRIVATE_KEY" : "VAPID_PUBLIC_KEY";
      context.addIssue({ code: "custom", path: [missing], message: "is required for push notifications" });
    }
    // Printed emails contain sign-in links, and on Vercel the terminal is a log that other people can read.
    if (env.EMAIL_TRANSPORT === "console" && env.VERCEL) {
      context.addIssue({ code: "custom", path: ["EMAIL_TRANSPORT"], message: "must be resend on Vercel" });
    }
  });

export type Env = z.infer<typeof envSchema>;

// Reports every problem at once, by name only: a value could be a password and errors end up in logs.
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map(issue => `  ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment variables (see .env.example):\n${problems.join("\n")}`);
}
