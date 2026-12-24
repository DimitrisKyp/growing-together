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
let lib: typeof import("@/lib/invitations") & typeof import("@/lib/friends");
let ann: User;
let bob: User;
let eve: User;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  lib = { ...(await import("@/lib/invitations")), ...(await import("@/lib/friends")) };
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
    for (let i = 0; i < 3; i++)
      expect(await lib.findInvitation(token)).toEqual({ email: bob.email, inviterId: ann.id, inviterName: "Ann" });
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

const befriend = async (a: User, b: User) => lib.acceptInvitation(await invite(a, b.email), b);
const friendsOf = async (user: User) => (await lib.listFriends(user.id)).map(friend => friend.name);
const onlySent = async (user: User) => {
  const [invitation, ...others] = await lib.listSentInvitations(user.id);
  expect(others).toEqual([]);
  return invitation;
};

describe("declining", () => {
  it("closes the invitation without the sender noticing", async () => {
    const token = await invite(ann, "new@example.com");
    const before = await onlySent(ann);
    await lib.declineInvitation(token);

    expect(await onlySent(ann)).toEqual(before);
    expect(await lib.createInvitation(ann.id, "new@example.com")).toEqual({ status: "already-invited" });
    expect(await lib.findInvitation(token)).toBeNull();
    expect(await lib.isInvited("new@example.com")).toBe(false);
  });

  it("can't be undone by sending again, or by cancelling and inviting again", async () => {
    await lib.declineInvitation(await invite(ann, bob.email));
    const renewed = await lib.renewInvitation(ann.id, (await onlySent(ann)).id);
    expect(renewed).toMatchObject({ deliver: false });
    expect(await lib.acceptInvitation(renewed!.token, bob)).toBe(false);

    await lib.cancelInvitation(ann.id, (await onlySent(ann)).id);
    expect(await lib.listSentInvitations(ann.id)).toEqual([]);
    expect(await lib.createInvitation(ann.id, bob.email)).toMatchObject({ status: "created", deliver: false });
  });
});

describe("the sender", () => {
  it("can send again: the new link works and the old one doesn't", async () => {
    const old = await invite(ann, bob.email);
    const renewed = await lib.renewInvitation(ann.id, (await onlySent(ann)).id);
    expect(renewed).toMatchObject({ email: bob.email, deliver: true });
    expect(await lib.acceptInvitation(old, bob)).toBe(false);
    expect(await lib.acceptInvitation(renewed!.token, bob)).toBe(true);
  });

  it("can cancel, and invite again", async () => {
    const token = await invite(ann, bob.email);
    await lib.cancelInvitation(ann.id, (await onlySent(ann)).id);
    expect(await lib.acceptInvitation(token, bob)).toBe(false);
    expect(await lib.isInvited(bob.email)).toBe(false);
    expect(await lib.createInvitation(ann.id, bob.email)).toMatchObject({ status: "created", deliver: true });
  });

  it("can't touch other people's invitations", async () => {
    const token = await invite(ann, bob.email);
    const { id } = await onlySent(ann);
    expect(await lib.getSentInvitation(eve.id, id)).toBeNull();
    expect(await lib.renewInvitation(eve.id, id)).toBeNull();
    await lib.cancelInvitation(eve.id, id);
    expect(await lib.acceptInvitation(token, bob)).toBe(true);
  });
});

describe("removing and blocking", () => {
  it("removes a friend for both, and leaves other friendships alone", async () => {
    await befriend(ann, bob);
    await befriend(eve, bob);
    await lib.removeFriend(ann.id, eve.id);
    expect(await friendsOf(bob)).toEqual(["Ann", "Eve"]);
    await lib.removeFriend(bob.id, ann.id);
    expect([await friendsOf(ann), await friendsOf(bob)]).toEqual([[], ["Eve"]]);
    await befriend(ann, bob);
    expect(await friendsOf(ann)).toEqual(["Bob"]);
  });

  it("ends the friendship, and looks like nothing happened to the blocked person", async () => {
    await befriend(ann, bob);
    await lib.blockPerson(ann.id, bob.id);
    expect([await friendsOf(ann), await friendsOf(bob), await lib.listBlocked(bob.id)]).toEqual([[], [], []]);
    expect(await lib.listBlocked(ann.id)).toEqual([{ id: bob.id, name: "Bob" }]);

    const attempt = await lib.createInvitation(bob.id, ann.email);
    const normal = await lib.createInvitation(bob.id, eve.email);
    expect(Object.keys(attempt)).toEqual(Object.keys(normal));
    expect(attempt).toMatchObject({ status: "created", deliver: false });
    expect((await lib.listSentInvitations(bob.id)).map(invitation => invitation.email).sort()).toEqual([ann.email, eve.email]);
    expect(await lib.createInvitation(ann.id, bob.email)).toEqual({ status: "blocked" });
  });

  it("can't be used on a stranger to learn their name", async () => {
    expect(await lib.blockFriend(eve.id, bob.id)).toBe(false);
    expect(await lib.listBlocked(eve.id)).toEqual([]);
    await befriend(eve, bob);
    expect(await lib.blockFriend(eve.id, bob.id)).toBe(true);
  });

  it("closes open invitations in both directions", async () => {
    const [fromBob, fromAnn] = [await invite(bob, ann.email), await invite(ann, bob.email)];
    await lib.blockPerson(ann.id, bob.id);
    expect(await lib.acceptInvitation(fromBob, ann)).toBe(false);
    expect(await lib.acceptInvitation(fromAnn, bob)).toBe(false);
    expect((await onlySent(bob)).email).toBe(ann.email);
  });

  it("never leaves a friendship when accepting and blocking happen together", async () => {
    for (let i = 0; i < 15; i++) {
      const token = await invite(bob, ann.email);
      await Promise.all([lib.acceptInvitation(token, ann), lib.blockPerson(ann.id, bob.id)]);
      expect(await friendsOf(ann)).toEqual([]);
      await database.db.execute(sql`truncate invitations, blocks, friendships`);
    }
  });

  it("allows invitations again after unblocking, but only the blocker can unblock", async () => {
    await lib.blockPerson(ann.id, bob.id);
    await lib.unblockPerson(bob.id, ann.id);
    expect(await lib.createInvitation(ann.id, bob.email)).toEqual({ status: "blocked" });
    await lib.unblockPerson(ann.id, bob.id);
    expect(await friendsOf(ann)).toEqual([]);
    expect(await befriend(bob, ann)).toBe(true);
  });
});

describe("a friend's page", () => {
  const addProfile = (user: User, changes: Partial<typeof schema.profiles.$inferInsert> = {}) =>
    database.db.insert(schema.profiles).values({
      userId: user.id,
      birthDay: 29,
      birthMonth: 2,
      birthYear: 1992,
      language: "en",
      roastLevel: "mild",
      ...changes,
    });
  // Bob is in the middle: Ann and Eve are his friends, not each other's.
  beforeEach(async () => {
    await befriend(ann, bob);
    await befriend(eve, bob);
  });

  it("shows the birthday, and the year only if they allow it", async () => {
    expect((await lib.getFriendDetails(ann.id, bob.id))?.birthday).toBeNull();
    await addProfile(bob);
    expect((await lib.getFriendDetails(ann.id, bob.id))?.birthday).toEqual({ day: 29, month: 2, year: null });
    await database.db.update(schema.profiles).set({ showBirthYear: true });
    expect((await lib.getFriendDetails(ann.id, bob.id))?.birthday).toEqual({ day: 29, month: 2, year: 1992 });
  });

  it("lists their other friends by name, without the viewer", async () => {
    await addProfile(ann);
    await addProfile(eve);
    expect((await lib.getFriendDetails(ann.id, bob.id))?.friends).toEqual(["Eve"]);
    expect((await lib.getFriendDetails(eve.id, bob.id))?.friends).toEqual(["Ann"]);
  });

  it("is closed to strangers, friends of friends, and former friends", async () => {
    await addProfile(eve);
    expect(await lib.getFriendDetails(ann.id, eve.id)).toBeNull();
    expect(await lib.getFriendDetails(ann.id, ann.id)).toBeNull();
    expect(await lib.getFriendDetails(ann.id, "00000000-0000-4000-8000-000000000000")).toBeNull();
    await lib.removeFriend(bob.id, ann.id);
    expect(await lib.getFriendDetails(ann.id, bob.id)).toBeNull();
  });

  it("leaves out people who hide or haven't finished onboarding", async () => {
    expect((await lib.getFriendDetails(ann.id, bob.id))?.friends).toEqual([]);
    await addProfile(eve, { hiddenFromFriendLists: true });
    expect((await lib.getFriendDetails(ann.id, bob.id))?.friends).toEqual([]);
    // Hiding is about other people's lists: Bob himself still sees Eve.
    expect(await friendsOf(bob)).toEqual(["Ann", "Eve"]);
  });

  it("hides blocked people from each other, in both directions", async () => {
    await addProfile(ann);
    await addProfile(eve);
    await lib.blockPerson(ann.id, eve.id);
    expect((await lib.getFriendDetails(ann.id, bob.id))?.friends).toEqual([]);
    expect((await lib.getFriendDetails(eve.id, bob.id))?.friends).toEqual([]);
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
