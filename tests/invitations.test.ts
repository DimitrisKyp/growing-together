import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { countInvitation } from "@/lib/rate-limit";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

type User = typeof schema.users.$inferSelect;
let database: Awaited<ReturnType<typeof openTestDatabase>>;
let lib: typeof import("@/lib/invitations");
let ann: User;
let bob: User;
let eve: User;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  lib = await import("@/lib/invitations");
}, 60_000);
afterAll(() => database?.close());
beforeEach(async () => {
  await database.db.execute(sql`truncate rate_limits, users cascade`);
  const people = ["Ann", "Bob", "Eve"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve] = await database.db.insert(schema.users).values(people).returning();
});

async function invite(from: User, email: string) {
  const invitation = await lib.createInvitation(from.id, email);
  if (invitation.status !== "created") throw new Error(invitation.status);
  return invitation.token;
}
const expireAll = () => database.db.execute(sql`update invitations set expires_at = now() - interval '1 second'`);
const invitations = () => database.db.select().from(schema.invitations);

describe("an invitation", () => {
  it("stores only a hash of its token, and lasts 7 days", async () => {
    const token = await invite(ann, bob.email);
    const [row] = await invitations();
    expect(JSON.stringify(row)).not.toContain(token);
    expect((row.expiresAt.getTime() - Date.now()) / 86_400_000).toBeCloseTo(7, 2);
    expect(await lib.findInvitation(row.tokenHash)).toBeNull();
  });

  it("can be opened many times, and accepted once", async () => {
    const token = await invite(ann, bob.email);
    for (let i = 0; i < 3; i++) expect(await lib.findInvitation(token)).toEqual({ email: bob.email, inviterName: "Ann" });
    const results = await Promise.all(Array.from({ length: 5 }, () => lib.acceptInvitation(token, bob)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await lib.findInvitation(token)).toBeNull();
  });

  it("makes friends in both directions, and nobody else", async () => {
    await lib.acceptInvitation(await invite(ann, bob.email), bob);
    await lib.acceptInvitation(await invite(eve, ann.email), ann);
    const names = async (user: User) => (await lib.listFriends(user.id)).map(friend => friend.name);
    expect([await names(ann), await names(bob), await names(eve)]).toEqual([["Bob", "Eve"], ["Ann"], ["Ann"]]);
  });

  it("can't be accepted by someone else who got hold of the link", async () => {
    const token = await invite(ann, bob.email);
    expect(await lib.acceptInvitation(token, eve)).toBe(false);
    expect(await lib.acceptInvitation(token, bob)).toBe(true);
  });

  it("stops working when it expires", async () => {
    const token = await invite(ann, bob.email);
    expect(await lib.isInvited("BOB@example.com")).toBe(true);
    await expireAll();
    expect(await lib.findInvitation(token)).toBeNull();
    expect(await lib.acceptInvitation(token, bob)).toBe(false);
    expect(await lib.isInvited(bob.email)).toBe(false);
    expect(await lib.listSentInvitations(ann.id)).toEqual([]);
  });

  it("isn't sent twice, until the first one expires", async () => {
    await invite(ann, bob.email);
    expect(await lib.createInvitation(ann.id, bob.email)).toEqual({ status: "already-invited" });
    await invite(eve, bob.email);
    await expireAll();
    await invite(ann, bob.email);
    // The expired one from Eve is gone too.
    expect(await invitations()).toHaveLength(1);
  });

  it("isn't needed between friends, and one answer settles two that crossed", async () => {
    await invite(bob, ann.email);
    await lib.acceptInvitation(await invite(ann, bob.email), bob);
    expect(await invitations()).toHaveLength(0);
    expect(await lib.createInvitation(ann.id, bob.email)).toEqual({ status: "already-friends" });
    expect(await lib.createInvitation(bob.id, ann.email)).toEqual({ status: "already-friends" });
  });
});

describe("countInvitation", () => {
  const count = async (user: User, email: string) => (await countInvitation(database.db, "secret", user.id, email)).allowed;

  it("limits one sender to 10 a day", async () => {
    for (let i = 0; i < 10; i++) expect(await count(ann, `friend${i}@example.com`)).toBe(true);
    expect(await count(ann, "one-more@example.com")).toBe(false);
    expect(await count(bob, "one-more@example.com")).toBe(true);
  });

  it("limits what one address receives from everybody to 3 a day", async () => {
    for (const user of [ann, bob, eve]) expect(await count(user, "popular@example.com")).toBe(true);
    expect(await count(ann, "popular@example.com")).toBe(false);
  });
});
