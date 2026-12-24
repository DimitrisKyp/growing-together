import { describe, expect, it } from "vitest";
import { authEmail, harmlessName, invitationEmail, localeOfLink } from "@/lib/auth-emails";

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

describe("invitationEmail", () => {
  it("has the link and the name, in the chosen language", () => {
    const email = invitationEmail("el", "Άννα", "https://app.example.com/el/invitation?token=abc");
    expect(email.subject).toContain("Άννα");
    expect(email.text).toContain("https://app.example.com/el/invitation?token=abc");
  });

  it.each([
    ["Win at https://evil.example/x", "Win at https evil. example x"],
    ["prize.com", "prize. com"],
    ["a@b.co\r\nBcc: x", "a b. co Bcc x"],
    ["J. R. O'Neil-Παπαδοπούλου", "J. R. O'Neil-Παπαδοπούλου"],
  ])("can't carry a link in the name: %j", (name, expected) => {
    expect(harmlessName(name)).toBe(expected);
  });
});
