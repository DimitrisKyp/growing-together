import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// Better Auth's own endpoints. The links in emails open these (/api/auth/verify-email, /reset-password/...),
// which then send the browser on to our pages.
export const { GET, POST } = toNextJsHandler(auth);
