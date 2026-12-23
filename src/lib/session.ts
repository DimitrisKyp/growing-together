import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "./auth";

// Only what pages need. The full session (token, IP address) never leaves this file.
export type CurrentUser = { id: string; name: string };

// Checks the session against the database on every request, so a signed-out or revoked session stops working
// at once. React's cache() runs it once per render, however many components ask.
// It reads the request's cookies, so whatever calls it must sit inside <Suspense> (Cache Components).
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { id: session.user.id, name: session.user.name } : null;
});
