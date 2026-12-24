// Tests the real settings in src/lib/auth.ts. Only its surroundings are replaced: the environment, the database
// connection, sending emails, and Next.js's after().
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { SESSION_SECONDS } from "@/lib/auth-rules";
import { openTestDatabase } from "./test-database";

const BASE_URL = "https://app.example.com";
const PASSWORD = "correct horse battery";
const NEW_PASSWORD = "another good password";

const test = vi.hoisted(() => ({
  db: undefined as unknown,
  emails: [] as { to: string; text: string }[],
  background: [] as Promise<unknown>[],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (promise: Promise<unknown>) => void test.background.push(promise) }));
vi.mock("@/lib/env", () => ({
  env: { BETTER_AUTH_URL: "https://app.example.com", BETTER_AUTH_SECRET: "test-secret-0123456789-abcdefghijk", ALLOW_OPEN_SIGN_UP: true },
}));
vi.mock("@/lib/email", () => ({ sendEmail: async (email: { to: string; text: string }) => void test.emails.push(email) }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let auth: (typeof import("@/lib/auth"))["auth"];
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  ({ auth } = await import("@/lib/auth"));
}, 60_000);
afterAll(() => database?.close());
beforeEach(async () => {
  await Promise.allSettled(test.background.splice(0));
  test.emails.length = 0;
  await database.db.execute(sql`truncate rate_limits, verifications, users cascade`);
});

type Options = { cookie?: string; origin?: string };
const request = (method: "GET" | "POST", url: string, body?: object, { cookie, origin = BASE_URL }: Options = {}) =>
  auth.handler(
    new Request(new URL(url, `${BASE_URL}/api/auth/`), {
      method,
      headers: { "x-forwarded-for": "192.0.2.1", origin, ...(body && { "content-type": "application/json" }), ...(cookie && { cookie }) },
      body: body && JSON.stringify(body),
    }),
  );

const sessionCookie = (response: Response) => response.headers.getSetCookie().find(cookie => cookie.includes("session_token="));
const cookieValue = (response: Response) => sessionCookie(response)?.split(";")[0] ?? "";
const isSignedIn = async (cookie: string) => (await (await request("GET", "get-session", undefined, { cookie })).json()) !== null;

async function lastLink() {
  await Promise.all(test.background.splice(0));
  return test.emails.at(-1)?.text.match(/https:\S+/)?.[0] ?? "";
}
async function signUpAndVerify() {
  await request("POST", "sign-up/email", { name: "Ann", email: "ann@example.com", password: PASSWORD, callbackURL: "/en/verify-email" });
  const link = await lastLink();
  return { link, response: await request("GET", link) };
}
const signIn = (password = PASSWORD) => request("POST", "sign-in/email", { email: "ann@example.com", password });

describe("the session cookie", () => {
  it("can't be read by scripts, sent over http, or sent by another site's form", async () => {
    await signUpAndVerify();
    const cookie = sessionCookie(await signIn());
    expect(cookie).toMatch(/^__Secure-/);
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).toMatch(/; SameSite=Lax/i);
    expect(cookie).toContain(`Max-Age=${SESSION_SECONDS}`);
    // No Domain: subdomains don't receive it.
    expect(cookie).not.toMatch(/; Domain=/i);
  });

  it("is refused when changed", async () => {
    await signUpAndVerify();
    const cookie = cookieValue(await signIn());
    expect(await isSignedIn(cookie)).toBe(true);
    expect(await isSignedIn(cookie.replace("session_token=", "session_token=x"))).toBe(false);
  });
});

describe("the end of a session", () => {
  it("comes with signing out, also for a copied cookie", async () => {
    await signUpAndVerify();
    const cookie = cookieValue(await signIn());
    await request("POST", "sign-out", {}, { cookie });
    expect(await isSignedIn(cookie)).toBe(false);
  });

  it("comes with resetting the password, on every device", async () => {
    await signUpAndVerify();
    const cookies = [cookieValue(await signIn()), cookieValue(await signIn())];
    await request("POST", "request-password-reset", { email: "ann@example.com", redirectTo: "/en/reset-password" });
    const token = new URL(await lastLink()).pathname.split("/").at(-1);

    expect((await request("POST", "reset-password", { newPassword: NEW_PASSWORD, token })).status).toBe(200);
    for (const cookie of cookies) expect(await isSignedIn(cookie)).toBe(false);
    expect((await signIn()).status).toBe(401);
    expect((await signIn(NEW_PASSWORD)).status).toBe(200);
    // The link works once.
    expect((await request("POST", "reset-password", { newPassword: PASSWORD, token })).status).toBe(400);
  });

  it("comes with its expiry date", async () => {
    await signUpAndVerify();
    const cookie = cookieValue(await signIn());
    await database.db.update(schema.sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect(await isSignedIn(cookie)).toBe(false);
  });
});

describe("extending a session", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const setDaysLeft = (days: number) => database.db.update(schema.sessions).set({ expiresAt: new Date(Date.now() + days * DAY) });

  it("renews the cookie and the database together, once a day", async () => {
    await signUpAndVerify();
    const cookie = cookieValue(await signIn());
    expect(sessionCookie(await request("GET", "get-session", undefined, { cookie }))).toBeUndefined();

    await setDaysLeft(5);
    const renewed = await request("GET", "get-session", undefined, { cookie });
    expect(sessionCookie(renewed)).toContain(`Max-Age=${SESSION_SECONDS}`);
  });

  it("doesn't happen when a page only reads the session", async () => {
    await signUpAndVerify();
    const cookie = cookieValue(await signIn());
    await setDaysLeft(5);
    const session = await auth.api.getSession({ headers: new Headers({ cookie }), query: { disableRefresh: true } });
    expect(session?.session.expiresAt.getTime()).toBeLessThan(Date.now() + 6 * DAY);
  });
});

describe("the verification link", () => {
  it("is needed before signing in, and signs in only once", async () => {
    await request("POST", "sign-up/email", { name: "Ann", email: "ann@example.com", password: PASSWORD });
    const link = await lastLink();
    expect((await signIn()).status).toBe(403);

    expect(sessionCookie(await request("GET", link))).toBeDefined();
    // The link stays in the inbox, the browser history and perhaps a forwarded email.
    expect(sessionCookie(await request("GET", link))).toBeUndefined();
  });
});

describe("requests from another site", () => {
  it("can't use the visitor's session", async () => {
    await signUpAndVerify();
    const cookie = cookieValue(await signIn());
    const response = await request("POST", "sign-out", {}, { cookie, origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(await isSignedIn(cookie)).toBe(true);
  });

  it("can't make our emails lead to their site", async () => {
    const body = { email: "ann@example.com", redirectTo: "https://evil.example/reset" };
    expect((await request("POST", "request-password-reset", body)).status).toBe(403);
  });
});
