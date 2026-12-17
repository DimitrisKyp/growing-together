import { z } from "zod";

const postgresUrl = z.url({ protocol: /^postgres(ql)?$/, error: "must be a postgresql:// address" });

const envSchema = z.object({
  DATABASE_URL: postgresUrl,
});

export type Env = z.infer<typeof envSchema>;

// Reports every problem at once, by name only: a value could be a password and errors end up in logs.
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (result.success) return result.data;

  const problems = result.error.issues.map(issue => `  ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid environment variables (see .env.example):\n${problems.join("\n")}`);
}
