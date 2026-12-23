import { describe, expect, it } from "vitest";
import { authEmail, localeOfLink } from "@/lib/auth-emails";

const BASE = "http://localhost:3000/api/auth";

describe("localeOfLink", () => {
  it("uses the language of the page the person came from", () => {
    expect(localeOfLink(`${BASE}/verify-email?token=abc&callbackURL=%2Fel%2Fverify-email`)).toBe("el");
    expect(localeOfLink(`${BASE}/reset-password/abc?callbackURL=%2Fen%2Freset-password`)).toBe("en");
  });

  it("falls back to English for anything else", () => {
    expect(localeOfLink(`${BASE}/verify-email?token=abc`)).toBe("en");
    expect(localeOfLink(`${BASE}/verify-email?token=abc&callbackURL=%2Ffr%2Fx`)).toBe("en");
    expect(localeOfLink(`${BASE}/verify-email?callbackURL=https%3A%2F%2Fel.example.com%2Fel`)).toBe("en");
    expect(localeOfLink("not a link")).toBe("en");
  });
});

describe("authEmail", () => {
  it("puts the link in the text, in the person's language", () => {
    const link = `${BASE}/reset-password/abc?callbackURL=%2Fel%2Freset-password`;
    const email = authEmail("reset", link);
    expect(email.text).toContain(link);
    expect(email.subject).toMatch(/κωδικ/i);
  });

  it("writes a verification email", () => {
    const link = `${BASE}/verify-email?token=abc&callbackURL=%2Fen%2Fverify-email`;
    expect(authEmail("verify", link)).toEqual({ subject: expect.stringMatching(/confirm/i), text: expect.stringContaining(link) });
  });
});
