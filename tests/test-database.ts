// Connects tests to TEST_DATABASE_URL and brings its tables up to date. Tests may wipe this database.
import { existsSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool, type PoolClient } from "pg";
import { connectionOptions } from "@/db/connection";
import * as schema from "@/db/schema";

export async function openTestDatabase() {
  // CI sets the address itself.
  if (!process.env.TEST_DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");
  const address = process.env.TEST_DATABASE_URL;
  if (!address) throw new Error("TEST_DATABASE_URL is missing. Run: npm run db:init");

  const options = connectionOptions(address);
  // Two checks, because a mistake here would delete real data.
  if (options.ssl || !options.database.endsWith("_test")) {
    throw new Error('TEST_DATABASE_URL must be a database on this PC with a name that ends in "_test"');
  }

  const pool = new Pool({ ...options, max: 10 });
  const db = drizzle(pool, { schema });
  let held: PoolClient | undefined;
  try {
    // Vitest runs test files at the same time. This lock makes the ones that share this database take turns;
    // Postgres releases it when the connection closes, even after a crash.
    const lock = await pool.connect();
    await lock.query("select pg_advisory_lock(1)");
    held = lock;
    await migrate(db, { migrationsFolder: "drizzle" });
  } catch (error) {
    held?.release(true);
    await pool.end();
    throw new Error("The test database can't be reached or migrated. Is it running? npm run db:start", { cause: error });
  }
  return {
    db,
    close: () => {
      held?.release(true);
      return pool.end();
    },
  };
}
