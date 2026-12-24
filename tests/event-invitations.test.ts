import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { eventInvitationMessage } from "@/lib/event-invitation-message";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let lib: typeof import("@/lib/event-invitations");
let events: typeof import("@/lib/events");
let friends: typeof import("@/lib/friends");
let groups: typeof import("@/lib/groups");
let [ann, bob, eve, zoe, max]: string[] = [];
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  events = await import("@/lib/events");
  lib = await import("@/lib/event-invitations");
  friends = await import("@/lib/friends");
  groups = await import("@/lib/groups");
}, 60_000);
afterAll(() => database?.close());

// Ann is friends with Bob and Eve. Zoe is a friend of both, and Max is only Zoe's: a stranger to Ann.
beforeEach(async () => {
  await database.db.execute(sql`truncate users, events cascade`);
  const people = ["Ann", "Bob", "Eve", "Zoe", "Max"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve, zoe, max] = (await database.db.insert(schema.users).values(people).returning()).map(user => user.id);
  await database.db.insert(schema.profiles).values(
    [ann, bob, eve, zoe, max].map(userId => ({
      userId,
      birthDay: 1,
      birthMonth: 1,
      language: "en" as const,
      roastLevel: "mild" as const,
    })),
  );
  for (const [a, b] of [
    [ann, bob],
    [ann, eve],
    [bob, zoe],
    [eve, zoe],
    [zoe, max],
  ]) {
    await database.db.insert(schema.friendships).values(friends.pair(a, b));
  }
});

const create = async (visibility: "secret" | "open", celebrants = [bob]) => {
  const input = { title: "Bob's party", occasion: "graduation", day: "2099-07-01", visibility, celebrants } as const;
  const result = await events.createEvent(ann, { ...input, celebrants: [...celebrants] }, "Europe/Athens");
  if (result.status !== "created") throw new Error(result.status);
  return result.id;
};
const invite = async (eventId: string, ...ids: string[]) => (await lib.inviteToEvent(ann, eventId, ids))?.map(person => person.userId);
const invitationOf = async (userId: string) => (await lib.listReceivedInvitations(userId))[0]?.id;

it("offers friends and friends of friends, and groups to pick them with", async () => {
  const group = (await groups.createGroup(ann, "Crew")) as string;
  await groups.saveGroup(ann, group, "Crew", [bob, eve]);
  expect(await lib.getInvitePage(ann, await create("secret"))).toEqual({
    title: "Bob's party",
    visibility: "secret",
    celebrants: [{ name: "Bob", isMe: false }],
    friends: [{ id: eve, name: "Eve" }],
    friendsOfFriends: [{ id: zoe, name: "Zoe", via: ["Bob", "Eve"] }],
    // Without Bob, although he is in the group.
    groups: [{ name: "Crew", memberIds: [eve] }],
    sent: [],
  });
});

it("leaves out friends of friends who are hidden or blocked, in either direction", async () => {
  const id = await create("secret");
  const offered = async () => (await lib.getInvitePage(ann, id))?.friendsOfFriends.length;
  await database.db.update(schema.profiles).set({ hiddenFromFriendLists: true }).where(eq(schema.profiles.userId, zoe));
  expect(await offered()).toBe(0);
  expect(await invite(id, zoe)).toEqual([]);
  await database.db.update(schema.profiles).set({ hiddenFromFriendLists: false });
  for (const [blockerId, blockedId] of [
    [ann, zoe],
    [zoe, ann],
  ]) {
    await database.db.insert(schema.blocks).values({ blockerId, blockedId });
    expect(await offered()).toBe(0);
    expect(await invite(id, zoe)).toEqual([]);
    await database.db.delete(schema.blocks);
  }
});

it("never invites the person a secret is kept from, a stranger, a member or the same person twice", async () => {
  const id = await create("secret");
  expect(await invite(id, bob, max, ann, randomUUID())).toEqual([]);
  expect(await invite(id, bob, eve)).toEqual([eve]);
  expect(await invite(id, eve)).toEqual([]);
  expect(await lib.listReceivedInvitations(bob)).toEqual([]);
});

it("is only for admins, and only while the event is being planned", async () => {
  const id = await create("open");
  await invite(id, eve);
  await lib.acceptEventInvitation(eve, await invitationOf(eve));
  // Eve is a member, Bob is the celebrant of an open event, and Zoe has nothing to do with it.
  for (const person of [eve, bob, zoe]) {
    expect(await lib.getInvitePage(person, id)).toBeNull();
    expect(await lib.inviteToEvent(person, id, [zoe, max])).toBeNull();
  }
  await database.db.update(schema.events).set({ stage: "completed", completedAt: new Date() });
  expect(await lib.inviteToEvent(ann, id, [zoe])).toBeNull();
});

it("says nothing about a secret event except who invited you", async () => {
  await invite(await create("secret"), eve);
  const id = await invitationOf(eve);
  const neutral = { id, inviter: "Ann", declined: false, visibility: "secret" };
  expect(await lib.listReceivedInvitations(eve)).toEqual([neutral]);
  expect(await lib.getReceivedInvitation(eve, id)).toEqual(neutral);
  // Somebody else's invitation looks like one that doesn't exist.
  expect(await lib.getReceivedInvitation(zoe, id)).toBeNull();
});

it("shows what an open event is about", async () => {
  await invite(await create("open"), eve);
  expect((await lib.listReceivedInvitations(eve))[0]).toMatchObject({
    title: "Bob's party",
    occasion: "graduation",
    day: { year: 2099, month: 7, day: 1 },
    celebrants: ["Bob"],
  });
});

it("gives access only after accepting, and works once", async () => {
  const eventId = await create("secret");
  await invite(eventId, eve);
  expect(await events.getEvent(eve, eventId)).toBeNull();
  const id = await invitationOf(eve);
  expect(await lib.acceptEventInvitation(zoe, id)).toBeNull();
  expect(await lib.acceptEventInvitation(eve, id)).toBe(eventId);
  expect((await events.getEvent(eve, eventId))?.members.map(member => member.role)).toEqual(["admin", "member"]);
  expect(await lib.acceptEventInvitation(eve, id)).toBeNull();
  // Taking part together doesn't make people friends.
  expect((await friends.listFriends(eve)).map(friend => friend.id).sort()).toEqual([ann, zoe].sort());
});

it("keeps a no: it can't be undone by cancelling and inviting again, only by the person themselves", async () => {
  const eventId = await create("secret");
  await invite(eventId, eve);
  const id = await invitationOf(eve);
  await lib.declineEventInvitation(zoe, id);
  expect(await invitationOf(eve)).toBe(id);
  await lib.declineEventInvitation(eve, id);
  expect(await lib.listReceivedInvitations(eve)).toEqual([]);
  await lib.cancelEventInvitation(ann, eventId, id);
  expect(await invite(eventId, eve)).toEqual([]);
  expect((await lib.getInvitePage(ann, eventId))?.sent).toEqual([{ id, name: "Eve", declined: true }]);
  expect(await lib.acceptEventInvitation(eve, id)).toBe(eventId);
});

it("can be cancelled by an admin of that event only", async () => {
  const eventId = await create("open");
  await invite(eventId, eve);
  const id = await invitationOf(eve);
  await lib.cancelEventInvitation(bob, eventId, id);
  await lib.cancelEventInvitation(ann, await create("open"), id);
  expect(await invitationOf(eve)).toBe(id);
  await lib.cancelEventInvitation(ann, eventId, id);
  expect(await lib.acceptEventInvitation(eve, id)).toBeNull();
});

it("disappears when the event is cancelled", async () => {
  const eventId = await create("open");
  await invite(eventId, eve);
  const id = await invitationOf(eve);
  await database.db.update(schema.events).set({ stage: "cancelled" });
  expect(await lib.getReceivedInvitation(eve, id)).toBeNull();
  expect(await lib.acceptEventInvitation(eve, id)).toBeNull();
});

it("ends when somebody blocks, and looks like an ordinary no to the one who was blocked", async () => {
  const eventId = await create("secret");
  await invite(eventId, eve, zoe);
  const id = await invitationOf(eve);
  await friends.blockPerson(eve, ann);
  expect(await lib.getReceivedInvitation(eve, id)).toBeNull();
  expect(await lib.acceptEventInvitation(eve, id)).toBeNull();
  await friends.blockPerson(ann, zoe);
  expect((await lib.getInvitePage(ann, eventId))?.sent).toEqual([{ id, name: "Eve", declined: true }]);
});

it("sends a message that gives nothing away on somebody's lock screen", () => {
  const { push, email } = eventInvitationMessage("en", "Ann evil.com", "some-id", "https://example.org");
  expect(push.path).toBe("/en/events/invitations/some-id");
  expect(email.text).toContain("https://example.org/en/events/invitations/some-id");
  expect(email.text).not.toContain("evil.com");
  expect(JSON.stringify([push, email]).toLowerCase()).not.toMatch(/secret|event for|party/);
});
