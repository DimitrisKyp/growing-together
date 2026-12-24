import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { MAX_SPECIAL_DATES } from "@/lib/date-rules";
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
let lib: typeof import("@/lib/special-dates");
let ann: User;
let bob: User;
let eve: User;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  lib = await import("@/lib/special-dates");
}, 60_000);
afterAll(() => database?.close());

const addProfile = (user: User, birthDay: number, birthMonth: number, changes: Partial<typeof schema.profiles.$inferInsert> = {}) =>
  database.db.insert(schema.profiles).values({ userId: user.id, birthDay, birthMonth, language: "en", roastLevel: "mild", ...changes });

// Ann and Bob are friends. Eve is Bob's friend, and a stranger to Ann.
beforeEach(async () => {
  await database.db.execute(sql`truncate users cascade`);
  const people = ["Ann", "Bob", "Eve"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve] = await database.db.insert(schema.users).values(people).returning();
  for (const other of [ann, eve]) {
    const [userA, userB] = [bob.id, other.id].sort();
    await database.db.insert(schema.friendships).values({ userA, userB });
  }
});

const NAME_DAY = { kind: "name_day", title: null, feast: null, day: 26, month: 10 } as const;
const now = new Date("2026-12-24T10:00:00Z");
const upcoming = async (user: User) =>
  (await lib.listUpcoming(user.id, "Europe/Athens", now)).map(date => [
    date.friend?.name ?? "You",
    date.title ?? date.kind,
    date.daysAway,
    date.turns,
  ]);

describe("upcoming dates", () => {
  it("are the viewer's and their friends', nearest first, and never a stranger's", async () => {
    await addProfile(ann, 1, 1);
    await addProfile(bob, 25, 12);
    await addProfile(eve, 26, 12);
    await lib.addMyDate(bob.id, { kind: "custom", title: "Anniversary", feast: null, day: 24, month: 12 });
    await lib.addMyDate(eve.id, NAME_DAY);
    expect(await upcoming(ann)).toEqual([
      ["Bob", "Anniversary", 0, null],
      ["Bob", "birthday", 1, null],
      ["You", "birthday", 8, null],
    ]);
  });

  it("show an age only when the friend shows their birth year, and always to themselves", async () => {
    await addProfile(ann, 1, 1, { birthYear: 1990 });
    await addProfile(bob, 25, 12, { birthYear: 1986 });
    expect(await upcoming(ann)).toEqual([
      ["Bob", "birthday", 1, null],
      ["You", "birthday", 8, 37],
    ]);
    await database.db.update(schema.profiles).set({ showBirthYear: true });
    expect((await upcoming(ann))[0]).toEqual(["Bob", "birthday", 1, 40]);
  });

  it("work out a moving name day, for its owner and for friends", async () => {
    await addProfile(ann, 1, 1);
    await addProfile(bob, 25, 12);
    await lib.addMyDate(bob.id, { kind: "name_day", title: null, feast: "george", day: null, month: null });
    expect(await upcoming(ann)).toContainEqual(["Bob", "name_day", 130, null]);
    expect((await lib.listMyDates(bob.id, "Europe/Athens", now))[0].next).toEqual({ year: 2027, month: 5, day: 3 });
  });

  it("start a new day when it starts for the viewer", async () => {
    await addProfile(ann, 1, 1);
    const lateEvening = new Date("2026-12-31T22:30:00Z");
    const daysAway = async (timeZone: string) => (await lib.listUpcoming(ann.id, timeZone, lateEvening))[0].daysAway;
    expect([await daysAway("Europe/Athens"), await daysAway("Europe/London"), await daysAway("America/New_York")]).toEqual([0, 1, 1]);
  });

  it("disappear with the friendship", async () => {
    await addProfile(ann, 1, 1);
    await addProfile(bob, 25, 12);
    await database.db.delete(schema.friendships);
    expect(await upcoming(ann)).toEqual([["You", "birthday", 8, null]]);
  });
});

describe("adding and deleting", () => {
  it("allows one name day, and up to the limit in total", async () => {
    expect(await lib.addMyDate(ann.id, NAME_DAY)).toBe("added");
    expect(await lib.addMyDate(ann.id, NAME_DAY)).toBe("has-name-day");
    expect(await lib.addMyDate(bob.id, NAME_DAY)).toBe("added");
    const custom = { kind: "custom", title: "Same", feast: null, day: 1, month: 1 } as const;
    for (let i = 1; i < MAX_SPECIAL_DATES; i++) expect(await lib.addMyDate(ann.id, custom)).toBe("added");
    expect(await lib.addMyDate(ann.id, custom)).toBe("too-many");
  });

  it("deletes only the person's own dates", async () => {
    await lib.addMyDate(ann.id, NAME_DAY);
    const [{ id }] = await lib.listMyDates(ann.id, "Europe/Athens", now);
    await lib.deleteMyDate(bob.id, id);
    expect(await lib.listMyDates(ann.id, "Europe/Athens", now)).toHaveLength(1);
    await lib.deleteMyDate(ann.id, id);
    expect(await lib.listMyDates(ann.id, "Europe/Athens", now)).toHaveLength(0);
  });

  it("is refused by the database when the date or the title makes no sense", async () => {
    for (const wrong of [
      { ...NAME_DAY, day: 31, month: 4 },
      { ...NAME_DAY, title: "Not allowed" },
      { ...NAME_DAY, day: null },
      { ...NAME_DAY, day: null, month: null },
      { ...NAME_DAY, feast: "george" as const },
      { kind: "custom" as const, title: "Easter lamb", feast: "easter" as const, day: null, month: null },
      { ...NAME_DAY, kind: "custom" as const },
    ]) {
      // Not through addMyDate: its types already refuse most of these.
      await expect(database.db.insert(schema.specialDates).values({ userId: ann.id, ...wrong })).rejects.toThrow();
    }
  });
});
