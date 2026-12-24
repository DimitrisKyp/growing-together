import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { auth } from "./auth";
import { SESSION_REFRESH_SECONDS, SESSION_SECONDS } from "./auth-rules";

// Only what pages need. The full session (token, IP address) never leaves this file.
// The session's id is not a secret; its token is.
export type CurrentUser = { id: string; sessionId: string; name: string; email: string; sessionNeedsRefresh: boolean };

// Checks the session against the database on every request, so a signed-out or revoked session stops working
// at once. React's cache() runs it once per render, however many components ask.
// It reads the request's cookies, so whatever calls it must sit inside <Suspense> (Cache Components).
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // disableRefresh: a page can't set cookies while it renders. Extending the session here would change only the
  // database, and the browser would still drop its cookie on the old date. KeepSignedIn extends both.
  const session = await auth.api.getSession({ headers: await headers(), query: { disableRefresh: true } });
  if (!session) return null;

  const secondsLeft = (session.session.expiresAt.getTime() - Date.now()) / 1000;
  return {
    id: session.user.id,
    sessionId: session.session.id,
    name: session.user.name,
    // Always confirmed: nobody gets a session before opening the link in their email.
    email: session.user.email,
    sessionNeedsRefresh: secondsLeft <= SESSION_SECONDS - SESSION_REFRESH_SECONDS,
  };
});
