import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { MAX_GROUPS } from "@/lib/group-rules";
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
let lib: typeof import("@/lib/groups");
let friends: typeof import("@/lib/friends");
let ann: User;
let bob: User;
let eve: User;
let zoe: User;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  lib = await import("@/lib/groups");
  friends = await import("@/lib/friends");
}, 60_000);
afterAll(() => database?.close());

// Ann is friends with Bob and Eve. Zoe is Bob's friend, and a stranger to Ann.
beforeEach(async () => {
  await database.db.execute(sql`truncate users cascade`);
  const people = ["Ann", "Bob", "Eve", "Zoe"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve, zoe] = await database.db.insert(schema.users).values(people).returning();
  for (const [a, b] of [
    [ann, bob],
    [ann, eve],
    [bob, zoe],
  ]) {
    await database.db.insert(schema.friendships).values(friends.pair(a.id, b.id));
  }
});

const create = async (owner: User, name: string) => (await lib.createGroup(owner.id, name)) as string;
const members = async (owner: User, id: string) =>
  (await lib.getGroup(owner.id, id))?.people.filter(person => person.isMember).map(person => person.name);

it("offers all friends, and saves the name and the members", async () => {
  const id = await create(ann, "Work");
  expect(await lib.getGroup(ann.id, id)).toEqual({
    name: "Work",
    people: [
      { id: bob.id, name: "Bob", isMember: false },
      { id: eve.id, name: "Eve", isMember: false },
    ],
  });
  await lib.saveGroup(ann.id, id, "Family", [bob.id, eve.id]);
  expect(await lib.listGroups(ann.id)).toEqual([{ id, name: "Family", members: 2 }]);
  await lib.saveGroup(ann.id, id, "Family", [eve.id]);
  expect(await members(ann, id)).toEqual(["Eve"]);
  await lib.saveGroup(ann.id, id, "Family", []);
  expect(await lib.listGroups(ann.id)).toEqual([{ id, name: "Family", members: 0 }]);
});

it("ignores people who aren't friends, the owner, and ids that don't exist", async () => {
  const id = await create(ann, "Work");
  await lib.saveGroup(ann.id, id, "Work", [bob.id, zoe.id, ann.id, randomUUID()]);
  const rows = await database.db.select().from(schema.groupMembers);
  expect(rows).toEqual([{ groupId: id, userId: bob.id }]);
});

it("can't be seen, changed or deleted by anyone else, not even a member", async () => {
  const id = await create(ann, "Work");
  await lib.saveGroup(ann.id, id, "Work", [bob.id]);
  expect(await lib.getGroup(bob.id, id)).toBeNull();
  expect(await lib.listGroups(bob.id)).toEqual([]);
  expect(await lib.saveGroup(bob.id, id, "Hacked", [])).toBe(false);
  await lib.deleteGroup(bob.id, id);
  expect(await lib.listGroups(ann.id)).toEqual([{ id, name: "Work", members: 1 }]);
  await lib.deleteGroup(ann.id, id);
  expect(await lib.listGroups(ann.id)).toEqual([]);
});

it.each(["removeFriend", "blockPerson"] as const)("%s takes both people out of each other's groups, for good", async action => {
  const [mine, theirs] = [await create(ann, "Mine"), await create(bob, "Theirs")];
  await lib.saveGroup(ann.id, mine, "Mine", [bob.id, eve.id]);
  await lib.saveGroup(bob.id, theirs, "Theirs", [ann.id, zoe.id]);
  await friends[action](ann.id, bob.id);
  // Friends again: nobody comes back by themselves.
  await database.db.insert(schema.friendships).values(friends.pair(ann.id, bob.id));
  expect(await members(ann, mine)).toEqual(["Eve"]);
  expect(await members(bob, theirs)).toEqual(["Zoe"]);
});

it("doesn't show somebody whose friendship ended while the group was being saved", async () => {
  const id = await create(ann, "Work");
  await database.db.insert(schema.groupMembers).values({ groupId: id, userId: zoe.id });
  expect(await lib.listGroups(ann.id)).toEqual([{ id, name: "Work", members: 0 }]);
  expect(await members(ann, id)).toEqual([]);
});

it("has a limit per person", async () => {
  await database.db.insert(schema.groups).values(Array.from({ length: MAX_GROUPS }, (_, i) => ({ ownerId: ann.id, name: `Group ${i}` })));
  expect(await lib.createGroup(ann.id, "One more")).toBeNull();
  expect(await lib.createGroup(bob.id, "First")).not.toBeNull();
});
