// Settings for drizzle-kit (migrations, Drizzle Studio) on the LOCAL database in .env.local.
// For production, see drizzle.production.config.ts.
import * as nextEnv from "@next/env";
import { defineConfig } from "drizzle-kit";
import { connectionOptions } from "./src/db/connection";

// @next/env is CommonJS: depending on who loads this file, its exports are direct or under `default`.
const { loadEnvConfig } = "loadEnvConfig" in nextEnv ? nextEnv : (nextEnv as { default: typeof import("@next/env") }).default;
loadEnvConfig(process.cwd(), true);

// `generate` and `check` need no database. Without an address, the other commands fail to connect.
const dbCredentials = connectionOptions(process.env.DATABASE_DIRECT_URL ?? "postgresql://missing@localhost:1/missing");

// ssl is false only for a database on this PC.
if (dbCredentials.ssl) {
  throw new Error("DATABASE_DIRECT_URL is not a local database. To migrate production, use: npm run db:migrate:production");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials,
  strict: true,
  verbose: true,
});
