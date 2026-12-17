import { SUPABASE_CA } from "./supabase-ca";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// Splits a postgresql:// address into options, so the app and drizzle-kit connect in the same way.
// pg does not encrypt unless told to. Everything except a local database must use TLS with a verified
// certificate: without the check, anyone on the network path could pretend to be the database.
export function connectionOptions(address: string) {
  const url = new URL(address);

  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1),
    ssl: LOCAL_HOSTS.includes(url.hostname) ? false : { ca: SUPABASE_CA, rejectUnauthorized: true },
  };
}
