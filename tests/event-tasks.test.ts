import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { MAX_TASKS } from "@/lib/event-rules";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let lib: typeof import("@/lib/event-tasks");
let events: typeof import("@/lib/events");
let [ann, bob, eve, zoe]: string[] = [];
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  events = await import("@/lib/events");
  lib = await import("@/lib/event-tasks");
}, 60_000);
afterAll(() => database?.close());

beforeEach(async () => {
  await database.db.execute(sql`truncate users, events cascade`);
  const people = ["Ann", "Bob", "Eve", "Zoe"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve, zoe] = (await database.db.insert(schema.users).values(people).returning()).map(user => user.id);
  const [userA, userB] = [ann, bob].sort();
  await database.db.insert(schema.friendships).values({ userA, userB });
});

// Ann plans it for Bob (or for herself), and Eve is a member. Zoe has nothing to do with it.
async function create(visibility: "secret" | "open", celebrant = bob) {
  const input = { title: "Party", occasion: "other", day: "2099-07-01", visibility, celebrants: [celebrant] } as const;
  const result = await events.createEvent(ann, { ...input, celebrants: [celebrant] }, "Europe/Athens");
  if (result.status !== "created") throw new Error(result.status);
  await database.db.insert(schema.eventPeople).values({ eventId: result.id, visibility, userId: eve, role: "member" });
  return result.id;
}
const tasks = async (userId: string, eventId: string) => (await lib.getChecklist(userId, eventId))?.tasks;
const titles = async (userId: string, eventId: string) => (await tasks(userId, eventId))?.map(task => task.title);
const idOf = async (eventId: string, title: string) => (await tasks(eve, eventId))?.find(task => task.title === title)?.id as string;
const finish = () => database.db.update(schema.events).set({ stage: "completed", completedAt: new Date() });

it("shows hidden tasks to everyone except the celebrant", async () => {
  const id = await create("open");
  await lib.addTask(ann, id, "Book a table", false);
  await lib.addTask(eve, id, "Surprise cake", true);
  expect(await titles(ann, id)).toEqual(["Book a table", "Surprise cake"]);
  expect(await titles(bob, id)).toEqual(["Book a table"]);
  expect((await lib.getChecklist(bob, id))?.canHide).toBe(false);
  expect(await lib.getChecklist(zoe, id)).toBeNull();
});

it("hides them from a celebrant who organises the event too", async () => {
  const id = await create("open", ann);
  await lib.addTask(eve, id, "Surprise cake", true);
  expect(await titles(ann, id)).toEqual([]);
  // Their own task can't be hidden from themselves.
  await lib.addTask(ann, id, "Buy drinks", true);
  expect(await titles(ann, id)).toEqual(["Buy drinks"]);
});

it("doesn't let a celebrant change a hidden task, even with its id", async () => {
  const id = await create("open", ann);
  await lib.addTask(eve, id, "Surprise cake", true);
  const task = await idOf(id, "Surprise cake");
  await lib.setTaskDone(ann, id, task, true);
  await lib.claimTask(ann, id, task);
  await lib.deleteTask(ann, id, task);
  expect(await tasks(eve, id)).toMatchObject([{ done: false, assignee: null, isHidden: true }]);
});

it("keeps the whole checklist of a secret event from its celebrant, also after the reveal", async () => {
  const id = await create("secret");
  // Without asking to hide it: in a secret event that isn't a choice.
  await lib.addTask(eve, id, "Hire a clown", false);
  expect(await lib.getChecklist(bob, id)).toBeNull();
  expect(await lib.addTask(bob, id, "Hello", false)).toBe("gone");
  expect(await database.db.select({ isSurprise: schema.eventTasks.isSurprise }).from(schema.eventTasks)).toEqual([{ isSurprise: true }]);
  await finish();
  expect(await lib.getChecklist(bob, id)).toBeNull();
});

it("gives a task to the first who takes it, and only they can give it back", async () => {
  const id = await create("secret");
  await lib.addTask(ann, id, "Balloons", false);
  const task = await idOf(id, "Balloons");
  await lib.claimTask(eve, id, task);
  await lib.claimTask(ann, id, task);
  await lib.releaseTask(ann, id, task);
  expect((await tasks(ann, id))?.[0].assignee).toEqual({ name: "Eve", isMe: false });
  await lib.releaseTask(eve, id, task);
  expect((await tasks(ann, id))?.[0].assignee).toBeNull();
});

it("lets anyone tick a task, but only its author or an admin delete it", async () => {
  const id = await create("secret");
  await lib.addTask(ann, id, "By Ann", false);
  await lib.addTask(eve, id, "By Eve", false);
  await lib.setTaskDone(eve, id, await idOf(id, "By Ann"), true);
  await lib.setTaskDone(eve, id, await idOf(id, "By Ann"), true);
  expect((await tasks(eve, id))?.map(task => [task.done, task.canDelete])).toEqual([
    [true, false],
    [false, true],
  ]);
  await lib.deleteTask(eve, id, await idOf(id, "By Ann"));
  expect(await titles(eve, id)).toHaveLength(2);
  await lib.deleteTask(ann, id, await idOf(id, "By Eve"));
  expect(await titles(eve, id)).toEqual(["By Ann"]);
});

it("needs the event that the task belongs to", async () => {
  const [mine, other] = [await create("secret"), await create("secret")];
  await lib.addTask(ann, mine, "Balloons", false);
  const task = await idOf(mine, "Balloons");
  await lib.setTaskDone(ann, other, task, true);
  await lib.deleteTask(ann, other, task);
  await lib.setTaskDone(zoe, mine, task, true);
  expect((await tasks(ann, mine))?.[0].done).toBe(false);
});

it("can only be read once the event is completed", async () => {
  const id = await create("open");
  await lib.addTask(ann, id, "Balloons", false);
  const task = await idOf(id, "Balloons");
  await finish();
  await lib.setTaskDone(ann, id, task, true);
  await lib.saveRsvp(eve, id, "maybe");
  expect(await lib.addTask(ann, id, "Too late", false)).toBe("gone");
  expect(await lib.getChecklist(ann, id)).toMatchObject({
    canChange: false,
    tasks: [{ title: "Balloons", done: false, canDelete: false }],
  });
  expect((await events.getEvent(eve, id))?.members.find(member => member.isMe)?.rsvp).toBeNull();
});

it("has a limit, and survives the account of whoever took a task", async () => {
  const id = await create("secret");
  await database.db
    .insert(schema.eventTasks)
    .values(Array.from({ length: MAX_TASKS }, () => ({ eventId: id, title: "x", createdBy: eve, assigneeId: eve })));
  expect(await lib.addTask(ann, id, "One more", false)).toBe("too-many");
  await database.db.delete(schema.users).where(eq(schema.users.id, eve));
  expect((await tasks(ann, id))?.[0]).toMatchObject({ title: "x", assignee: null });
});

it("saves only your own answer, and only when you take part", async () => {
  const id = await create("secret");
  await lib.saveRsvp(eve, id, "not_going");
  await lib.saveRsvp(bob, id, "going");
  await lib.saveRsvp(zoe, id, "going");
  const answers = await database.db.select({ userId: schema.eventPeople.userId, rsvp: schema.eventPeople.rsvp }).from(schema.eventPeople);
  expect(Object.fromEntries(answers.map(({ userId, rsvp }) => [userId, rsvp]))).toEqual({
    [ann]: "going",
    [bob]: null,
    [eve]: "not_going",
  });
  // The database refuses it as well.
  await expect(database.db.update(schema.eventPeople).set({ rsvp: "going" }).where(eq(schema.eventPeople.userId, bob))).rejects.toThrow();
});
