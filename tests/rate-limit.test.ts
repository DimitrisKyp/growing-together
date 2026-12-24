import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/db/schema";
import { countAttempt, deleteExpired, RATE_LIMITS, rateLimitHook } from "@/lib/rate-limit";
import { openTestDatabase } from "./test-database";

const SECRET = "test-secret-that-is-long-enough-000000";
const BASE_URL = "http://localhost:3000";

let database: Awaited<ReturnType<typeof openTestDatabase>>;
beforeAll(async () => {
  database = await openTestDatabase();
}, 60_000);
afterAll(() => database?.close());
beforeEach(() => database.db.execute(sql`truncate rate_limits, users cascade`));

const expireAll = () => database.db.execute(sql`update rate_limits set expires_at = now() - interval '1 second'`);
const rows = () => database.db.select().from(schema.rateLimits);

describe("countAttempt", () => {
  const rule = { max: 5, seconds: 60 };

  it("lets exactly the maximum through when attempts arrive together", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => countAttempt(database.db, "same", rule)));
    expect(results.filter(result => result.allowed)).toHaveLength(5);
  });

  it("says how long to wait, and starts again afterwards", async () => {
    for (let i = 0; i < 5; i++) await countAttempt(database.db, "key", rule);
    const blocked = await countAttempt(database.db, "key", rule);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(50);
    expect(blocked.retryAfter).toBeLessThanOrEqual(60);

    await expireAll();
    expect(await countAttempt(database.db, "key", rule)).toMatchObject({ allowed: true, isNew: true });
  });

  it("deletes only expired rows", async () => {
    await countAttempt(database.db, "old", rule);
    await expireAll();
    await countAttempt(database.db, "current", rule);
    await deleteExpired(database.db);
    expect((await rows()).map(row => row.key)).toEqual(["current"]);
  });
});

describe("rateLimitHook", () => {
  // Better Auth's own limiter is off, so these tests can only pass because of ours.
  const createAuth = () =>
    betterAuth({
      baseURL: BASE_URL,
      secret: SECRET,
      database: drizzleAdapter(database.db, { provider: "pg", schema, usePlural: true }),
      emailAndPassword: { enabled: true, sendResetPassword: async () => {} },
      hooks: { before: rateLimitHook(database.db, SECRET) },
      advanced: { database: { generateId: "uuid" } },
      rateLimit: { enabled: false },
      logger: { disabled: true },
      telemetry: { enabled: false },
    });

  let auth: ReturnType<typeof createAuth>;
  beforeAll(() => {
    auth = createAuth();
  });

  // The two ways in: a request to /api/auth, and auth.api as our Server Actions use it. Both return the status.
  const post = (path: string, body: object, ip: string) =>
    auth.handler(
      new Request(`${BASE_URL}/api/auth${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL, "x-forwarded-for": ip },
        body: JSON.stringify(body),
      }),
    );
  const signInByRequest = async (email: string, ip: string) =>
    (await post("/sign-in/email", { email, password: "wrong-password" }, ip)).status;
  const signInByApi = (email: string, ip: string) =>
    auth.api.signInEmail({ body: { email, password: "wrong-password" }, headers: new Headers({ "x-forwarded-for": ip }) }).then(
      () => 200,
      (error: { statusCode: number }) => error.statusCode,
    );

  it.each([
    ["a direct request", signInByRequest],
    ["a Server Action", signInByApi],
  ])("blocks the 11th sign-in through %s", async (_name, signIn) => {
    for (let i = 0; i < 10; i++) expect(await signIn("a@example.com", "192.0.2.1")).toBe(401);
    expect(await signIn("a@example.com", "192.0.2.1")).toBe(429);
  });

  it("counts both ways in together, however the email is written", async () => {
    for (let i = 0; i < 5; i++) await signInByApi("a@example.com", "192.0.2.1");
    for (let i = 0; i < 5; i++) await signInByRequest("A@Example.com", "192.0.2.1");
    expect(await signInByApi("a@example.com", "192.0.2.1")).toBe(429);
  });

  it("doesn't let one attacker lock the owner out", async () => {
    for (let i = 0; i < 40; i++) await signInByRequest("owner@example.com", "192.0.2.1");
    expect(await signInByRequest("owner@example.com", "198.51.100.7")).toBe(401);
  });

  it("stops one address from trying many accounts", async () => {
    for (let i = 0; i < 30; i++) expect(await signInByRequest(`user${i}@example.com`, "192.0.2.1")).toBe(401);
    expect(await signInByRequest("another@example.com", "192.0.2.1")).toBe(429);
  });

  it("limits reset emails to one person from many addresses, whether or not they have an account", async () => {
    const reset = (ip: string) => post("/request-password-reset", { email: "a@example.com" }, ip);
    for (let i = 1; i <= 3; i++) expect((await reset(`192.0.2.${i}`)).status).toBe(200);
    const blocked = await reset("192.0.2.4");
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(3500);
  });

  it("answers bad input without failing", async () => {
    expect((await post("/sign-in/email", { email: { $ne: 1 }, password: "x" }, "192.0.2.1")).status).toBe(400);
  });

  it("stores no email or IP address", async () => {
    await signInByRequest("a@example.com", "192.0.2.1");
    const stored = JSON.stringify(await rows());
    expect(stored).not.toContain("example.com");
    expect(stored).not.toContain("192.0.2.1");
  });

  it("names endpoints that exist", () => {
    const paths = Object.values(auth.api).map(endpoint => (endpoint as { path?: string }).path);
    for (const path of Object.keys(RATE_LIMITS)) expect(paths).toContain(path);
  });
});
