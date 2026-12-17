// Settings for drizzle-kit (migrations, Drizzle Studio). Uses the database in .env.local.
// WARNING: until the local database exists (task 0.9), that is the PRODUCTION database.
import * as nextEnv from "@next/env";
import { defineConfig } from "drizzle-kit";
import { connectionOptions } from "./src/db/connection";

// @next/env is CommonJS: depending on who loads this file, its exports are direct or under `default`.
const { loadEnvConfig } = "loadEnvConfig" in nextEnv ? nextEnv : (nextEnv as { default: typeof import("@next/env") }).default;
loadEnvConfig(process.cwd(), true);

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  // `generate` and `check` need no database. Without an address, the other commands fail to connect.
  dbCredentials: connectionOptions(process.env.DATABASE_DIRECT_URL ?? "postgresql://missing@localhost:1/missing"),
  strict: true,
  verbose: true,
});
