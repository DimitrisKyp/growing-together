// What a valid push subscription is. No server code here, so it can be tested and shared.
import { z } from "zod";

// The services behind Chrome, Firefox, Safari and Edge.
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];

// The address comes from the browser, and our server sends requests to it. Without this list, somebody could make the
// server call any address, such as one only it can reach (server-side request forgery).
export function isPushEndpoint(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, port, username, password } = new URL(value);
  return protocol === "https:" && !port && !username && !password && HOSTS.some(host => host.test(hostname));
}

export const subscriptionInput = z.object({
  endpoint: z.string().max(2000).refine(isPushEndpoint),
  keys: z.object({
    // 65 and 16 bytes, as base64url.
    p256dh: z.string().regex(/^[\w-]{87}=?$/),
    auth: z.string().regex(/^[\w-]{22}(==)?$/),
  }),
});
export type Subscription = z.infer<typeof subscriptionInput>;

// What public/sw.js receives. `path` is the page a tap opens.
export type PushMessage = { title: string; body: string; path: string };
