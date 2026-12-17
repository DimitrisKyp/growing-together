import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

// Sends "/" to "/en" or "/el", from the remembered choice or the browser's language.
export default createMiddleware(routing);

export const config = {
  // Skip API routes, Next.js internals and files (anything with a dot).
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
