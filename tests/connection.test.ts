import { describe, expect, it } from "vitest";
import { connectionOptions } from "@/db/connection";

describe("connectionOptions", () => {
  it("always verifies the certificate of a remote database", () => {
    const { ssl } = connectionOptions("postgresql://user:pass@db.example.com:6543/postgres");
    expect(ssl).toMatchObject({ rejectUnauthorized: true, ca: expect.stringContaining("BEGIN CERTIFICATE") });
  });

  it("cannot be weakened from the address", () => {
    const { ssl } = connectionOptions("postgresql://user:pass@db.example.com/postgres?sslmode=disable");
    expect(ssl).toMatchObject({ rejectUnauthorized: true });
  });

  it("is not fooled by a remote host that starts with localhost", () => {
    expect(connectionOptions("postgresql://user:pass@localhost.example.com/postgres").ssl).not.toBe(false);
  });

  it("uses no TLS for a local database", () => {
    expect(connectionOptions("postgresql://user:pass@localhost:5432/app").ssl).toBe(false);
  });

  it("decodes special characters in the password", () => {
    const options = connectionOptions("postgresql://user:p%40ss%2Fword@localhost/app");
    expect(options).toMatchObject({ password: "p@ss/word", port: 5432, database: "app" });
  });
});
