import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env-schema";

describe("parseEnv", () => {
  it("accepts a Postgres address", () => {
    const DATABASE_URL = "postgresql://user:pass@localhost:5432/app";
    expect(parseEnv({ DATABASE_URL })).toEqual({ DATABASE_URL });
  });

  it("names the variable that is missing", () => {
    expect(() => parseEnv({})).toThrow(/DATABASE_URL/);
  });

  it("never prints a wrong value, because it could be a secret", () => {
    const read = () => parseEnv({ DATABASE_URL: "https://user:hunter2@example.com" });
    expect(read).toThrow(/DATABASE_URL/);
    expect(read).not.toThrow(/hunter2/);
  });
});
