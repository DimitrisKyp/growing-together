import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { eventInput, MAX_ACTIVE_EVENTS, readEventForm, type NewEvent } from "@/lib/event-rules";
import { formatNames } from "@/lib/format-names";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

it("formatNames joins names in the reader's language", () => {
  const people = [
    { name: "Ann", isMe: false },
    { name: "Bob", isMe: true },
  ];
  expect(formatNames("en", people, "you")).toBe("Ann and you");
  expect(formatNames("el", people, "εσένα")).toBe("Ann και εσένα");
});

describe("the form", () => {
  const [me, friend]: string[] = [randomUUID(), randomUUID()];
  const today = { year: 2026, month: 12, day: 24 };
  const VALID = { title: " Party ", occasion: "graduation", celebrants: friend, visibility: "secret", day: "2026-12-24" };
  const parse = (changes: Partial<typeof VALID> = {}, more: string[] = []) => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ ...VALID, ...changes })) data.append(name, value);
    for (const id of more) data.append("celebrants", id);
    return eventInput(me, today).safeParse(readEventForm(data));
  };
  const wrong = (...args: Parameters<typeof parse>) => parse(...args).error?.issues.map(issue => issue.path[0]);

  it("accepts any occasion, today, and several people, each once", () => {
    expect(parse({}, [friend]).data).toEqual({ ...VALID, title: "Party", celebrants: [friend] });
    expect(parse({ visibility: "open", occasion: "anniversary" }, [me]).data?.celebrants).toEqual([friend, me]);
  });

  it("refuses a secret event for yourself, alone or with somebody else", () => {
    expect(wrong({ celebrants: me })).toEqual(["visibility"]);
    expect(wrong({}, [me])).toEqual(["visibility"]);
  });

  it.each([
    ["title", { title: "  " }],
    ["title", { title: "x".repeat(81) }],
    ["occasion", { occasion: "revenge" }],
    ["celebrants", { celebrants: "somebody" }],
    ["visibility", { visibility: "" }],
    ["day", { day: "2026-12-23" }],
    ["day", { day: "2027-02-30" }],
    ["day", { day: "2036-01-01" }],
    ["day", { day: "" }],
  ])("refuses a wrong %s: %o", (field, changes) => {
    expect(wrong(changes)).toContain(field);
  });
});

describe("events", () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let lib: typeof import("@/lib/events");
  let ann: string;
  let bob: string;
  let eve: string;
  let zoe: string;
  const now = new Date("2026-12-24T10:00:00Z");

  beforeAll(async () => {
    database = await openTestDatabase();
    test.db = database.db;
    lib = await import("@/lib/events");
  }, 60_000);
  afterAll(() => database?.close());

  // Ann is friends with Bob and Eve. Zoe is a stranger.
  beforeEach(async () => {
    await database.db.execute(sql`truncate users, events cascade`);
    const people = ["Ann", "Bob", "Eve", "Zoe"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
    [ann, bob, eve, zoe] = (await database.db.insert(schema.users).values(people).returning()).map(user => user.id);
    for (const friend of [bob, eve]) {
      const [userA, userB] = [ann, friend].sort();
      await database.db.insert(schema.friendships).values({ userA, userB });
    }
  });

  const create = async (changes: Partial<NewEvent> = {}) => {
    const input: NewEvent = {
      title: "Party",
      occasion: "birthday",
      celebrants: [bob],
      visibility: "secret",
      day: "2026-12-31",
      ...changes,
    };
    return lib.createEvent(ann, input, "Europe/Athens");
  };
  const createdId = async (changes: Partial<NewEvent> = {}) => {
    const result = await create(changes);
    if (result.status !== "created") throw new Error(result.status);
    return result.id;
  };
  const titles = async (userId: string) => (await lib.listEvents(userId, now)).map(event => event.title);

  it("makes the creator an admin, and shows them everything", async () => {
    const id = await createdId();
    expect(await lib.getEvent(ann, id, now)).toEqual({
      title: "Party",
      occasion: "birthday",
      visibility: "secret",
      stage: "planning",
      day: { year: 2026, month: 12, day: 31 },
      daysAway: 7,
      isSurprised: false,
      deletedAt: null,
      isListed: true,
      canInvite: true,
      canManage: true,
      canLeave: false,
      celebrants: [{ name: "Bob", isMe: false }],
      members: [{ name: "Ann", role: "admin", rsvp: "going", isMe: true }],
      canAnswer: true,
    });
    expect(await titles(ann)).toEqual(["Party"]);
  });

  it("hides a secret event from everyone it is for, exactly like one that doesn't exist", async () => {
    const id = await createdId({ celebrants: [bob, eve], occasion: "anniversary" });
    for (const person of [bob, eve, zoe]) {
      expect(await lib.getEvent(person, id, now)).toBeNull();
      expect(await lib.getEvent(person, randomUUID(), now)).toBeNull();
      expect(await lib.listEvents(person, now)).toEqual([]);
    }
    // The reveal.
    await database.db.update(schema.events).set({ stage: "completed", completedAt: now });
    expect(await titles(bob)).toEqual(["Party"]);
    expect((await lib.getEvent(eve, id, now))?.members).toEqual([{ name: "Ann", role: "admin", rsvp: null, isMe: false }]);
    expect(await lib.getEvent(zoe, id, now)).toBeNull();
  });

  it("lets the celebrant of an open event take part from the start, but no other friend", async () => {
    const id = await createdId({ visibility: "open" });
    expect((await lib.getEvent(bob, id, now))?.celebrants).toEqual([{ name: "Bob", isMe: true }]);
    expect((await lib.getEvent(bob, id, now))?.canInvite).toBe(false);
    expect(await titles(bob)).toEqual(["Party"]);
    expect(await lib.getEvent(eve, id, now)).toBeNull();
    expect(await titles(eve)).toEqual([]);
  });

  it("can be for yourself, together with somebody else", async () => {
    const id = await createdId({ visibility: "open", celebrants: [ann, bob] });
    const event = await lib.getEvent(ann, id, now);
    expect(event?.celebrants.map(person => person.name)).toEqual(["Ann", "Bob"]);
    expect(event?.members.find(member => member.isMe)?.role).toBe("admin");
  });

  it("is only for friends, and saves nothing when one of them isn't", async () => {
    expect(await create({ celebrants: [zoe] })).toEqual({ status: "not-friends" });
    expect(await create({ celebrants: [bob, zoe] })).toEqual({ status: "not-friends" });
    expect(await create({ celebrants: [randomUUID()] })).toEqual({ status: "not-friends" });
    expect(await database.db.select().from(schema.events)).toEqual([]);
  });

  it("disappears for everyone when it is cancelled", async () => {
    const id = await createdId({ visibility: "open" });
    await database.db.update(schema.events).set({ stage: "cancelled" });
    expect(await lib.getEvent(ann, id, now)).toBeNull();
    expect(await titles(ann)).toEqual([]);
  });

  it("has a limit per person", async () => {
    for (let i = 0; i < MAX_ACTIVE_EVENTS; i++) await createdId();
    expect(await create()).toEqual({ status: "too-many" });
  });

  describe("the database itself", () => {
    const { eventPeople, events } = schema;

    it("refuses to give the celebrant of a secret event any role", async () => {
      const id = await createdId();
      for (const role of ["admin", "member"] as const) {
        await expect(database.db.update(eventPeople).set({ role }).where(eq(eventPeople.userId, bob))).rejects.toThrow();
      }
      const values = { eventId: id, userId: eve, visibility: "secret", role: "admin", isCelebrant: true } as const;
      await expect(database.db.insert(eventPeople).values(values)).rejects.toThrow();
      // Not even by claiming that the event is open.
      await expect(database.db.insert(eventPeople).values({ ...values, visibility: "open" })).rejects.toThrow();
      await expect(database.db.update(eventPeople).set({ isCelebrant: true }).where(eq(eventPeople.userId, ann))).rejects.toThrow();
    });

    it("refuses to change whether an event is secret", async () => {
      await createdId();
      await expect(database.db.update(events).set({ visibility: "open" })).rejects.toThrow();
    });

    it("deletes the people together with the event", async () => {
      await createdId();
      await database.db.delete(events);
      expect(await database.db.select().from(eventPeople)).toEqual([]);
    });
  });
});
