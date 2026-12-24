import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { env } from "@/lib/env";
import { connectionOptions } from "./connection";
import * as schema from "./schema";

// Every running server instance has its own pool, so it stays small: Supabase's pooler does the sharing.
// If all are busy, a request fails after 10 seconds instead of waiting forever.
// In development it is kept on globalThis, because each hot reload would otherwise open a new one.
const globalForDb = globalThis as typeof globalThis & { pool?: Pool };
const pool = globalForDb.pool ?? new Pool({ ...connectionOptions(env.DATABASE_URL), max: 5, connectionTimeoutMillis: 10_000 });
if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db = drizzle(pool, { schema });
