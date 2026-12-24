import { eq, inArray, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { eventNoticeMessage } from "@/lib/event-notice-message";
import { NOTICE_KINDS } from "@/lib/event-rules";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown, sendEmail: vi.fn(), sendPush: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: { BETTER_AUTH_URL: "https://example.org" } }));
vi.mock("@/lib/email", () => ({ sendEmail: test.sendEmail }));
vi.mock("@/lib/push", () => ({ sendPush: test.sendPush }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let lib: typeof import("@/lib/event-changes");
let events: typeof import("@/lib/events");
let notices: typeof import("@/lib/event-notices");
let invitations: typeof import("@/lib/event-invitations");
let tasks: typeof import("@/lib/event-tasks");
let history: typeof import("@/lib/event-history");
let [ann, bob, eve, zoe]: string[] = [];
const { eventPeople, eventTasks, users } = schema;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  events = await import("@/lib/events");
  lib = await import("@/lib/event-changes");
  notices = await import("@/lib/event-notices");
  invitations = await import("@/lib/event-invitations");
  tasks = await import("@/lib/event-tasks");
  history = await import("@/lib/event-history");
}, 60_000);
afterAll(() => database?.close());

beforeEach(async () => {
  test.sendEmail.mockReset().mockResolvedValue(undefined);
  test.sendPush.mockReset().mockResolvedValue(0);
  await database.db.execute(sql`truncate users, events, event_notices, event_history cascade`);
  const people = ["Ann", "Bob", "Eve", "Zoe"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve, zoe] = (await database.db.insert(users).values(people).returning()).map(user => user.id);
  const profile = { birthDay: 1, birthMonth: 1, language: "en", roastLevel: "mild" } as const;
  await database.db.insert(schema.profiles).values([ann, bob, eve, zoe].map(userId => ({ userId, ...profile })));
  for (const friend of [bob, eve, zoe]) {
    const [userA, userB] = [ann, friend].sort();
    await database.db.insert(schema.friendships).values({ userA, userB });
  }
});

// Ann plans it for Bob; Eve joined before Zoe.
async function create(visibility: "secret" | "open" = "secret", { members = [eve, zoe], day = "2099-07-01" } = {}) {
  const input = { title: "Bob's party", occasion: "other", day, visibility, celebrants: [bob] } as const;
  const result = await events.createEvent(ann, { ...input, celebrants: [bob] }, "Europe/Athens");
  if (result.status !== "created") throw new Error(result.status);
  for (const [index, userId] of members.entries()) {
    const joinedAt = new Date(Date.now() + (index + 1) * 1000);
    await database.db.insert(eventPeople).values({ eventId: result.id, visibility, userId, role: "member", rsvp: "going", joinedAt });
  }
  return result.id;
}
const admins = async (eventId: string) =>
  (await database.db.select().from(eventPeople).where(eq(eventPeople.eventId, eventId)))
    .filter(person => person.role === "admin")
    .map(person => person.userId);
const stage = async (eventId: string) => (await database.db.select().from(schema.events).where(eq(schema.events.id, eventId)))[0]?.stage;
const kinds = async (userId: string, now?: Date) => (await notices.listNotices(userId, now)).map(notice => notice.kind);

describe("admins", () => {
  it("can add and remove admins, also themselves, but not the last one", async () => {
    const id = await create();
    expect(await lib.removeAdmin(ann, id, ann)).toBe("last-admin");
    await lib.makeAdmin(ann, id, eve);
    expect(await kinds(eve)).toEqual(["made_admin"]);
    expect(await lib.removeAdmin(ann, id, ann)).toBe("done");
    expect(await admins(id)).toEqual([eve]);
    // Ann can't do anything any more.
    expect(await lib.makeAdmin(ann, id, ann)).toBeNull();
    expect(await lib.getManagePage(ann, id)).toBeNull();
  });

  it("never make the celebrant of a secret event an admin, and nobody who isn't in it", async () => {
    const id = await create("secret", { members: [eve] });
    await lib.makeAdmin(ann, id, bob);
    await lib.makeAdmin(ann, id, zoe);
    expect(await admins(id)).toEqual([ann]);
    expect(await kinds(bob)).toEqual([]);
  });

  it("can remove people, but not the celebrants", async () => {
    const id = await create("open");
    await database.db.insert(eventTasks).values({ eventId: id, title: "Balloons", assigneeId: eve });
    await lib.removePerson(ann, id, eve);
    await lib.removePerson(ann, id, bob);
    expect(await events.getEvent(eve, id)).toBeNull();
    expect((await events.getEvent(bob, id))?.members.map(member => member.name)).toEqual(["Ann", "Bob", "Zoe"]);
    expect((await database.db.select().from(eventTasks))[0].assigneeId).toBeNull();
  });

  it("are the only ones who can", async () => {
    const id = await create("open", { members: [eve] });
    for (const person of [eve, bob, zoe]) {
      expect(await lib.getManagePage(person, id)).toBeNull();
      expect(await lib.makeAdmin(person, id, person)).toBeNull();
      expect(await lib.removeAdmin(person, id, ann)).toBeNull();
      expect(await lib.removePerson(person, id, eve)).toBeNull();
      expect(await lib.changeDay(person, id, "2099-08-01")).toBeNull();
      expect(await lib.cancelEvent(person, id)).toBeNull();
      expect(await lib.completeEvent(person, id)).toBeNull();
    }
  });
});

describe("there is always an admin", () => {
  it("when the last one leaves: whoever joined first takes over and is told", async () => {
    const id = await create();
    expect(await lib.leaveEvent(ann, id)).toBe("left");
    expect(await admins(id)).toEqual([eve]);
    expect(await kinds(eve)).toEqual(["made_admin"]);
    expect(await kinds(zoe)).toEqual([]);
  });

  it("when the last one deletes their account", async () => {
    const id = await create();
    await database.db.delete(users).where(eq(users.id, ann));
    expect(await admins(id)).toEqual([eve]);
    // Several at once.
    await database.db.delete(users).where(inArray(users.id, [eve, zoe]));
    expect(await stage(id)).toBe("cancelled");
  });

  it("when two leave at the same moment", async () => {
    for (let i = 0; i < 5; i++) {
      const id = await create();
      await lib.makeAdmin(ann, id, eve);
      await Promise.all([lib.leaveEvent(ann, id), lib.leaveEvent(eve, id)]);
      expect(await admins(id)).toEqual([zoe]);
      await Promise.all([lib.makeAdmin(zoe, id, zoe), lib.cancelEvent(zoe, id)]);
    }
  });

  it("and the celebrant of an open event is the last choice, although they were there first", async () => {
    const id = await create("open", { members: [eve] });
    await lib.leaveEvent(ann, id);
    expect(await admins(id)).toEqual([eve]);
    await lib.leaveEvent(eve, id);
    expect(await admins(id)).toEqual([bob]);
  });

  it("never the celebrant of a secret event: with nobody else left it is cancelled", async () => {
    const id = await create("secret", { members: [] });
    expect(await lib.leaveEvent(ann, id)).toBe("alone");
    await database.db.delete(users).where(eq(users.id, ann));
    expect(await stage(id)).toBe("cancelled");
    expect(await kinds(bob)).toEqual([]);
  });

  it("and somebody it is for: when they delete their account, the others hear that it is off", async () => {
    const id = await create();
    await database.db.delete(users).where(eq(users.id, bob));
    expect(await events.getEvent(ann, id)).toBeNull();
    expect(await kinds(ann)).toEqual(["cancelled"]);
    expect(await kinds(eve)).toEqual(["cancelled"]);
  });
});

it("celebrants can't leave, because it is for them", async () => {
  const id = await create("open");
  expect(await lib.leaveEvent(bob, id)).toBeNull();
});

it("changing the date tells the others, asks them again and moves the deadline", async () => {
  const id = await create("open");
  const deadline = async () => (await database.db.select().from(schema.events))[0].purgeAt.toISOString();
  // Midnight in Athens after the seventh day, in summer (UTC+3) and in winter (UTC+2).
  expect(await deadline()).toBe("2099-07-08T21:00:00.000Z");
  expect(await lib.changeDay(ann, id, "2099-07-01")).toBe("same");
  expect(await lib.changeDay(ann, id, "2099-12-01")).toBe("done");
  expect(await deadline()).toBe("2099-12-08T22:00:00.000Z");
  const event = await events.getEvent(eve, id);
  expect(event?.day.month).toBe(12);
  expect(event?.members.map(member => member.rsvp)).toEqual(["going", null, null, null]);
  expect([await kinds(ann), await kinds(bob), await kinds(eve)]).toEqual([[], ["postponed"], ["postponed"]]);
});

it("cancelling hides it from everyone at once and leaves only the news", async () => {
  const id = await create();
  await invitations.inviteToEvent(ann, id, []);
  await lib.changeDay(ann, id, "2099-12-01");
  expect(await lib.cancelEvent(ann, id)).toBe("done");
  for (const person of [ann, bob, eve]) expect(await events.getEvent(person, id)).toBeNull();
  expect([await kinds(ann), await kinds(bob), await kinds(eve)]).toEqual([["cancelled"], [], ["cancelled"]]);
  expect(await lib.cancelEvent(ann, id)).toBeNull();
});

it("can be completed from the day itself, in the time zone of the event, and only once", async () => {
  const id = await create("open", { day: "2099-07-01" });
  // Still 30 June in Athens, and then 1 July there, although it is 30 June in UTC both times.
  expect(await lib.completeEvent(ann, id, new Date("2099-06-30T20:59:00Z"))).toBe("too-early");
  const now = new Date("2099-06-30T21:01:00Z");
  expect(await lib.completeEvent(ann, id, now)).toBe("done");
  expect(await lib.completeEvent(ann, id, now)).toBeNull();
  expect(await lib.cancelEvent(ann, id)).toBeNull();
  expect(await kinds(eve)).toEqual(["completed"]);
});

it("can't be read after the deadline, even if the job is late", async () => {
  const id = await create("open", { day: "2099-07-01" });
  expect(await events.getEvent(eve, id, new Date("2099-07-08T20:59:00Z"))).not.toBeNull();
  const late = new Date("2099-07-08T21:00:00Z");
  expect(await events.getEvent(eve, id, late)).toBeNull();
  expect(await events.listEvents(eve, late)).toEqual([]);
  expect(await lib.completeEvent(ann, id, late)).toBeNull();
  const done = new Date("2099-07-02T10:00:00Z");
  await lib.completeEvent(ann, id, done);
  expect(await events.getEvent(eve, id, new Date("2099-07-03T09:59:00Z"))).not.toBeNull();
  expect(await events.getEvent(eve, id, new Date("2099-07-03T10:00:00Z"))).toBeNull();
});

describe("completing", () => {
  const day = "2026-06-01";
  const now = new Date("2026-06-02T10:00:00Z");
  const later = new Date("2026-06-03T10:00:00Z");

  it("reveals a secret event to its celebrant, without the people who don't want to be listed", async () => {
    const id = await create("secret", { day: "2099-07-01" });
    await tasks.saveShowAsContributor(zoe, id, false);
    await database.db.update(schema.events).set({ day });
    expect(await events.getEvent(bob, id, now)).toBeNull();
    await lib.completeEvent(ann, id, now);
    expect(await kinds(bob, now)).toEqual(["revealed"]);
    expect(await kinds(zoe, now)).toEqual(["completed"]);
    expect(await kinds(bob, later)).toEqual([]);
    const event = await events.getEvent(bob, id, now);
    expect(event).toMatchObject({ isSurprised: true, canManage: false, canAnswer: false, deletedAt: later });
    expect(event?.members.map(member => member.name)).toEqual(["Ann", "Eve"]);
    // The others still see everyone.
    expect((await events.getEvent(eve, id, now))?.members).toHaveLength(3);
  });

  it("leaves a summary for those who took part, from the moment the event is deleted", async () => {
    const id = await create("secret", { members: [eve], day });
    await database.db.update(eventPeople).set({ showAsContributor: false }).where(eq(eventPeople.userId, eve));
    await lib.completeEvent(ann, id, now);
    expect(await history.listHistory(ann, new Date(later.getTime() - 1))).toEqual([]);
    const summary = { id, title: "Bob's party", occasion: "other", day: { year: 2026, month: 6, day: 1 } };
    expect(await history.listHistory(bob, later)).toEqual([
      { ...summary, celebrants: [{ name: "Bob", isMe: true }], contributors: [{ name: "Ann", isMe: false }] },
    ]);
    // Eve isn't on the list, but it is her history too. Zoe wasn't there.
    expect(await history.listHistory(eve, later)).toHaveLength(1);
    expect(await history.listHistory(zoe, later)).toEqual([]);
    // It doesn't need the event, and whoever deletes their account disappears from it.
    await database.db.delete(schema.events);
    await database.db.delete(users).where(eq(users.id, ann));
    expect((await history.listHistory(bob, later))[0].contributors).toEqual([]);
  });

  it("is the only way into the history", async () => {
    const id = await create("secret", { day });
    await lib.cancelEvent(ann, id);
    expect(await database.db.select().from(schema.eventHistory)).toEqual([]);
  });

  it("doesn't let a celebrant hide their own name", async () => {
    const id = await create("open");
    await tasks.saveShowAsContributor(bob, id, false);
    expect((await database.db.select().from(eventPeople)).every(person => person.showAsContributor)).toBe(true);
    expect((await events.getEvent(bob, id))?.isListed).toBeNull();
  });
});

describe("the notices", () => {
  it("are sent once, by push or else by email", async () => {
    await lib.cancelEvent(ann, await create());
    test.sendPush.mockImplementation(async ({ userId }) => (userId === eve ? 1 : 0));
    await Promise.all([notices.deliverNotices(), notices.deliverNotices()]);
    await notices.deliverNotices();
    expect(test.sendPush).toHaveBeenCalledTimes(2);
    // Ann cancelled it herself.
    expect(test.sendEmail.mock.calls.map(([email]) => email.to)).toEqual(["zoe@example.com"]);
  });

  it("are tried again later when they fail, but not for ever, nor when they were read meanwhile", async () => {
    test.sendEmail.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await lib.cancelEvent(ann, await create());
    const at = (minutes: number) => notices.deliverNotices(new Date(Date.now() + minutes * 60_000));
    expect(await at(0)).toEqual({ sent: 0, failed: 2 });
    expect(await at(5)).toEqual({ sent: 0, failed: 0 });
    await notices.dismissNotices(
      zoe,
      (await notices.listNotices(zoe)).map(({ id }) => id),
    );
    expect(await at(11)).toEqual({ sent: 0, failed: 1 });
    expect(await at(22)).toEqual({ sent: 0, failed: 1 });
    expect(await at(33)).toEqual({ sent: 0, failed: 0 });
  });

  it("can be dismissed only by their owner", async () => {
    await lib.cancelEvent(ann, await create());
    const ids = (await notices.listNotices(eve)).map(({ id }) => id);
    await notices.dismissNotices(zoe, ids);
    expect(await kinds(eve)).toEqual(["cancelled"]);
    await notices.dismissNotices(eve, ids);
    expect(await kinds(eve)).toEqual([]);
  });

  it("never say on a lock screen which event it is", () => {
    for (const kind of NOTICE_KINDS) {
      const { push, email } = eventNoticeMessage("en", kind, "some-id", "https://example.org");
      expect(push.path).toMatch(/^\/en/);
      expect(`${push.title} ${push.body} ${email.text}`.toLowerCase()).not.toMatch(/secret|party|bob/);
    }
  });
});
