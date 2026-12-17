// Settings for `npm run db:migrate:production`, the only command that changes the production database.
// Its address is in .env.production-db, which Next.js never loads, so the app can't use it by accident.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig } from "drizzle-kit";
import { connectionOptions } from "./src/db/connection";

const { DATABASE_DIRECT_URL } = parseEnv(readFileSync(".env.production-db", "utf8"));
if (!DATABASE_DIRECT_URL) throw new Error("DATABASE_DIRECT_URL is missing in .env.production-db");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dbCredentials: connectionOptions(DATABASE_DIRECT_URL),
  strict: true,
  verbose: true,
});
