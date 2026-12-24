import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env-schema";

const VALID = {
  DATABASE_URL: "postgresql://user:pass@localhost:5432/app",
  BETTER_AUTH_SECRET: "x".repeat(32),
  BETTER_AUTH_URL: "http://localhost:3000",
  EMAIL_TRANSPORT: "console",
};

describe("parseEnv", () => {
  it("accepts a complete local setup, with sign-up closed by default", () => {
    expect(parseEnv(VALID)).toMatchObject({ ...VALID, ALLOW_OPEN_SIGN_UP: false });
  });

  it("names the variables that are missing", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL[\s\S]*BETTER_AUTH_SECRET[\s\S]*BETTER_AUTH_URL[\s\S]*EMAIL_TRANSPORT/);
  });

  it("never prints a wrong value, because it could be a secret", () => {
    const read = () => parseEnv({ ...VALID, DATABASE_URL: "https://user:hunter2@example.com" });
    expect(read).toThrow(/DATABASE_URL/);
    expect(read).not.toThrow(/hunter2/);
  });

  it("rejects a short auth secret", () => {
    expect(() => parseEnv({ ...VALID, BETTER_AUTH_SECRET: "short" })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("opens sign-up only for the exact value true", () => {
    expect(parseEnv({ ...VALID, ALLOW_OPEN_SIGN_UP: "true" }).ALLOW_OPEN_SIGN_UP).toBe(true);
    expect(() => parseEnv({ ...VALID, ALLOW_OPEN_SIGN_UP: "yes" })).toThrow(/ALLOW_OPEN_SIGN_UP/);
  });

  it("needs a key and a sender to send with Resend", () => {
    expect(() => parseEnv({ ...VALID, EMAIL_TRANSPORT: "resend" })).toThrow(/RESEND_API_KEY[\s\S]*EMAIL_FROM/);
    const resend = { ...VALID, EMAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_x", EMAIL_FROM: "App <a@example.com>" };
    expect(parseEnv(resend).EMAIL_TRANSPORT).toBe("resend");
  });

  it("needs both Google values or neither", () => {
    expect(() => parseEnv({ ...VALID, GOOGLE_CLIENT_ID: "id" })).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() => parseEnv({ ...VALID, GOOGLE_CLIENT_SECRET: "secret" })).toThrow(/GOOGLE_CLIENT_ID/);
    // As in a copied .env.example.
    expect(() => parseEnv({ ...VALID, GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "" })).not.toThrow();
  });

  it("needs both push keys or neither, in the right form", () => {
    const [VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY] = ["B".repeat(87), "p".repeat(43)];
    expect(parseEnv({ ...VALID, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY }).VAPID_PUBLIC_KEY).toBe(VAPID_PUBLIC_KEY);
    expect(() => parseEnv({ ...VALID, VAPID_PUBLIC_KEY })).toThrow(/VAPID_PRIVATE_KEY/);
    expect(() => parseEnv({ ...VALID, VAPID_PUBLIC_KEY: "short", VAPID_PRIVATE_KEY })).toThrow(/VAPID_PUBLIC_KEY/);
    expect(parseEnv({ ...VALID, VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "" }).VAPID_PUBLIC_KEY).toBeUndefined();
  });

  it("rejects a cron secret that is easy to guess, but not an empty line", () => {
    expect(() => parseEnv({ ...VALID, CRON_SECRET: "secret" })).toThrow(/CRON_SECRET/);
    expect(() => parseEnv({ ...VALID, CRON_SECRET: "" })).not.toThrow();
  });

  it("refuses to print emails on Vercel, where the terminal is a shared log", () => {
    expect(() => parseEnv({ ...VALID, VERCEL: "1" })).toThrow(/EMAIL_TRANSPORT/);
  });
});
