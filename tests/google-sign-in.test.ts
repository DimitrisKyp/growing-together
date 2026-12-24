// Tests the real settings in src/lib/auth.ts with a pretend Google: only its token endpoint is replaced.
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { NAME_MAX_LENGTH } from "@/lib/auth-rules";
import { openTestDatabase } from "./test-database";

const BASE_URL = "https://app.example.com";

const test = vi.hoisted(() => ({
  db: undefined as unknown,
  env: {
    BETTER_AUTH_URL: "https://app.example.com",
    BETTER_AUTH_SECRET: "test-secret-0123456789-abcdefghijk",
    GOOGLE_CLIENT_ID: "test-client",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    ALLOW_OPEN_SIGN_UP: true,
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/env", () => ({ env: test.env }));
vi.mock("@/lib/email", () => ({ sendEmail: async () => {} }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

type Auth = (typeof import("@/lib/auth"))["auth"];
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let openAuth: Auth;
let inviteOnlyAuth: Auth;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  ({ auth: openAuth } = await import("@/lib/auth"));
  vi.resetModules();
  test.env.ALLOW_OPEN_SIGN_UP = false;
  ({ auth: inviteOnlyAuth } = await import("@/lib/auth"));
}, 60_000);
afterAll(() => {
  vi.unstubAllGlobals();
  return database?.close();
});
beforeEach(() => database.db.execute(sql`truncate rate_limits, verifications, users cascade`));

type Profile = { sub: string; email: string; email_verified: boolean; name: string };
const ANN: Profile = { sub: "google-ann", email: "ann@example.com", email_verified: true, name: "Ann" };

function pretendGoogleReturns(profile: Profile) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const idToken = `${part({ alg: "RS256" })}.${part(profile)}.signature`;
  vi.stubGlobal("fetch", async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url !== "https://oauth2.googleapis.com/token") throw new Error(`Unexpected request to ${url}`);
    return Response.json({ access_token: "secret-access", refresh_token: "secret-refresh", id_token: idToken, token_type: "Bearer" });
  });
}

const start = (auth: Auth, body: object = {}) =>
  auth.handler(
    new Request(`${BASE_URL}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE_URL, "x-forwarded-for": "192.0.2.1" },
      body: JSON.stringify({ provider: "google", callbackURL: "/en", errorCallbackURL: "/en/sign-in", ...body }),
    }),
  );

// The whole trip: our site, Google, and back. `cookie: false` is a browser that never started it.
async function signInWithGoogle(auth: Auth, profile = ANN, { cookie = true, answer = "code=abc" } = {}) {
  pretendGoogleReturns(profile);
  const started = await start(auth);
  const google = new URL((await started.json()).url);
  const cookies = started.headers.getSetCookie().map(value => value.split(";")[0]);
  const response = await auth.handler(
    new Request(`${BASE_URL}/api/auth/callback/google?${answer}&state=${google.searchParams.get("state")}`, {
      headers: cookie ? { cookie: cookies.join("; ") } : {},
    }),
  );
  return {
    google,
    location: response.headers.get("location"),
    signedIn: response.headers.getSetCookie().some(value => /session_token=[^;]/.test(value)),
  };
}

const addUser = async (emailVerified: boolean) => {
  const [user] = await database.db.insert(schema.users).values({ name: "Ann", email: ANN.email, emailVerified }).returning();
  await database.db.insert(schema.accounts).values({ userId: user.id, providerId: "credential", accountId: user.id, password: "hash" });
  return user;
};
const googleAccounts = () => database.db.select().from(schema.accounts).where(eq(schema.accounts.providerId, "google"));
const users = () => database.db.select().from(schema.users);

describe("Google sign-in", () => {
  it("asks Google only for identity, with our address to return to", async () => {
    const { google } = await signInWithGoogle(openAuth);
    expect(google.origin).toBe("https://accounts.google.com");
    expect(google.searchParams.get("redirect_uri")).toBe(`${BASE_URL}/api/auth/callback/google`);
    expect(google.searchParams.get("scope")?.split(" ").sort()).toEqual(["email", "openid", "profile"]);
    expect(google.searchParams.get("code_challenge_method")).toBe("S256");
  });

  it("creates an account and stores none of Google's tokens, also after signing in again", async () => {
    expect(await signInWithGoogle(openAuth)).toMatchObject({ location: "/en", signedIn: true });
    expect(await signInWithGoogle(openAuth)).toMatchObject({ location: "/en", signedIn: true });
    expect(await users()).toMatchObject([{ email: ANN.email, name: "Ann", emailVerified: true }]);
    expect(await googleAccounts()).toMatchObject([{ accountId: ANN.sub, accessToken: null, refreshToken: null, idToken: null }]);
  });

  it("keeps names within our limit", async () => {
    await signInWithGoogle(openAuth, { ...ANN, name: "A".repeat(500) });
    expect((await users())[0].name).toHaveLength(NAME_MAX_LENGTH);
  });
});

describe("an email that already has an account", () => {
  it("opens that account when both sides confirmed the address", async () => {
    const user = await addUser(true);
    expect(await signInWithGoogle(openAuth)).toMatchObject({ location: "/en", signedIn: true });
    expect(await users()).toHaveLength(1);
    expect(await googleAccounts()).toMatchObject([{ userId: user.id }]);
  });

  it("is refused when it was never confirmed here: a stranger may have made it", async () => {
    await addUser(false);
    expect(await signInWithGoogle(openAuth)).toMatchObject({ location: "/en/sign-in?error=account_not_linked", signedIn: false });
    expect(await googleAccounts()).toHaveLength(0);
  });

  it("is refused when Google didn't confirm it", async () => {
    await addUser(true);
    const result = await signInWithGoogle(openAuth, { ...ANN, email_verified: false });
    expect(result).toMatchObject({ location: "/en/sign-in?error=account_not_linked", signedIn: false });
    expect(await googleAccounts()).toHaveLength(0);
  });
});

describe("invite-only sign-up", () => {
  const signUp = async () => {
    const response = await inviteOnlyAuth.handler(
      new Request(`${BASE_URL}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: BASE_URL, "x-forwarded-for": "192.0.2.1" },
        body: JSON.stringify({ name: "Ann", email: "Ann@Example.com", password: "correct horse battery" }),
      }),
    );
    const body = await response.json();
    return { status: response.status, keys: Object.keys(body).sort(), userKeys: Object.keys(body.user ?? {}).sort() };
  };
  const invite = async (expiresAt: Date) => {
    const [inviter] = await database.db.insert(schema.users).values({ name: "Bob", email: "bob@example.com" }).returning();
    await database.db.insert(schema.invitations).values({ inviterId: inviter.id, email: ANN.email, tokenHash: "hash", expiresAt });
  };
  const annExists = async () => (await users()).some(user => user.email === ANN.email);

  it("answers a direct request the same with and without an invitation, but creates only the invited account", async () => {
    const refused = await signUp();
    expect(await annExists()).toBe(false);
    await invite(new Date(Date.now() + 60_000));
    expect(await signUp()).toEqual(refused);
    expect(refused.status).toBe(200);
    expect(await annExists()).toBe(true);
  });

  it("lets an invited person in with Google", async () => {
    await invite(new Date(Date.now() + 60_000));
    expect(await signInWithGoogle(inviteOnlyAuth)).toMatchObject({ location: "/en", signedIn: true });
  });

  it("ignores an expired invitation", async () => {
    await invite(new Date(Date.now() - 1000));
    await signUp();
    expect(await signInWithGoogle(inviteOnlyAuth)).toMatchObject({ location: "/en/sign-in?error=signup_disabled", signedIn: false });
    expect(await annExists()).toBe(false);
  });
});

describe("what Google sign-in refuses", () => {
  it("new people while the app is invite-only, but not those who have an account", async () => {
    expect(await signInWithGoogle(inviteOnlyAuth)).toMatchObject({ location: "/en/sign-in?error=signup_disabled", signedIn: false });
    expect(await users()).toHaveLength(0);
    await addUser(true);
    expect(await signInWithGoogle(inviteOnlyAuth)).toMatchObject({ location: "/en", signedIn: true });
  });

  it("requests to sign up anyway while the app is invite-only", async () => {
    pretendGoogleReturns(ANN);
    const started = await start(inviteOnlyAuth, { requestSignUp: true });
    const state = new URL((await started.json()).url).searchParams.get("state");
    const cookie = started.headers.getSetCookie().map(value => value.split(";")[0]);
    await inviteOnlyAuth.handler(
      new Request(`${BASE_URL}/api/auth/callback/google?code=abc&state=${state}`, { headers: { cookie: cookie.join("; ") } }),
    );
    expect(await users()).toHaveLength(0);
  });

  it("a new person whose address Google didn't confirm", async () => {
    const result = await signInWithGoogle(openAuth, { ...ANN, email_verified: false });
    expect(result).toMatchObject({ location: "/en/sign-in?error=email_not_verified", signedIn: false });
  });

  it("an answer in a browser that didn't start the sign-in", async () => {
    const result = await signInWithGoogle(openAuth, ANN, { cookie: false });
    expect(result).toMatchObject({ location: "/en/sign-in?error=state_mismatch", signedIn: false });
    expect(await users()).toHaveLength(0);
  });

  it("nothing to complain about when someone cancels", async () => {
    const result = await signInWithGoogle(openAuth, ANN, { answer: "error=access_denied" });
    expect(result).toMatchObject({ location: "/en/sign-in?error=access_denied", signedIn: false });
  });

  it("tokens sent directly, and return addresses on another site", async () => {
    expect((await start(openAuth, { idToken: { token: "x.y.z" } })).status).toBe(404);
    expect((await start(openAuth, { callbackURL: "https://evil.example" })).status).toBe(403);
  });
});
