// Settings for drizzle-kit (migrations, Drizzle Studio). Loads only the development env files, so
// `npm run db:migrate` can't reach production by accident.
import * as nextEnv from "@next/env";
import { defineConfig } from "drizzle-kit";

// @next/env is CommonJS: depending on who loads this file, its exports are direct or under `default`.
const { loadEnvConfig } = "loadEnvConfig" in nextEnv ? nextEnv : (nextEnv as { default: typeof import("@next/env") }).default;
loadEnvConfig(process.cwd(), true);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_DIRECT_URL ?? "" },
  strict: true,
  verbose: true,
});
