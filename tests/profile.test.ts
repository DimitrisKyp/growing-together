import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { isRealBirthday, onboardingInput, profileInput, readProfileForm } from "@/lib/profile-rules";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown, user: null as { id: string } | null }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/session", () => ({ getCurrentUser: async () => test.user }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

describe("isRealBirthday", () => {
  const today = new Date("2026-12-24T10:00:00Z");
  it.each([
    [29, 2, null, true],
    [29, 2, 2000, true],
    [29, 2, 2001, false],
    [30, 2, null, false],
    [31, 4, null, false],
    [0, 1, null, false],
    [1, 13, null, false],
    [24, 12, 2026, true],
    [25, 12, 2026, false],
    [1, 1, 1906, true],
    [1, 1, 1905, false],
  ])("%i/%i/%s -> %s", (day, month, year, expected) => {
    expect(isRealBirthday(day, month, year, today)).toBe(expected);
  });
});

describe("the form", () => {
  const VALID = {
    name: " Ann ",
    birthDay: "7",
    birthMonth: "3",
    birthYear: "",
    language: "el",
    timeZone: "Asia/Tokyo",
    theme: "midnight",
    roastLevel: "spicy",
  };
  const read = (changes: Record<string, string> = {}) => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ ...VALID, ...changes })) data.set(name, value);
    return readProfileForm(data);
  };
  const wrongFields = (changes: Record<string, string>) => [
    ...new Set(profileInput.safeParse(read(changes)).error?.issues.map(issue => issue.path[0])),
  ];

  it("accepts a profile, with the year left out and hidden by default", () => {
    expect(profileInput.parse(read())).toEqual({
      name: "Ann",
      birthday: { day: 7, month: 3, year: null },
      showBirthYear: false,
      hiddenFromFriendLists: false,
      language: "el",
      timeZone: "Asia/Tokyo",
      theme: "midnight",
      roastLevel: "spicy",
    });
  });

  it.each([
    ["name", { name: "   " }],
    ["name", { name: "A".repeat(61) }],
    ["birthday", { birthDay: "31", birthMonth: "4" }],
    ["birthday", { birthMonth: "" }],
    ["birthday", { birthYear: "87" }],
    ["birthday", { birthYear: "2999" }],
    ["roastLevel", { roastLevel: "nuclear" }],
    ["theme", { theme: "<script>" }],
    ["language", { language: "xx" }],
    ["timeZone", { timeZone: "Mars/Olympus" }],
  ])("rejects a wrong %s: %o", (field, changes) => {
    expect(wrongFields(changes)).toEqual([field]);
  });

  it("needs only the essentials for onboarding", () => {
    const data = new FormData();
    for (const name of ["name", "birthDay", "birthMonth", "birthYear", "roastLevel"] as const) data.set(name, VALID[name]);
    expect(onboardingInput.parse(readProfileForm(data)).timeZone).toBe("Europe/Athens");
    data.set("timeZone", "Mars/Olympus");
    expect(onboardingInput.parse(readProfileForm(data)).timeZone).toBe("Europe/Athens");
    data.set("timeZone", "America/New_York");
    expect(onboardingInput.parse(readProfileForm(data)).timeZone).toBe("America/New_York");
  });
});

describe("saving", () => {
  const ESSENTIALS = { birthDay: 7, birthMonth: 3, birthYear: 1990, language: "en", roastLevel: "mild" } as const;
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let saveProfile: (typeof import("@/lib/profile"))["saveProfile"];
  let getMyProfile: (typeof import("@/lib/profile"))["getMyProfile"];
  beforeAll(async () => {
    database = await openTestDatabase();
    test.db = database.db;
    ({ saveProfile, getMyProfile } = await import("@/lib/profile"));
  }, 60_000);
  afterAll(() => database?.close());
  beforeEach(() => database.db.execute(sql`truncate users cascade`));

  const addUser = async (email: string) => (await database.db.insert(schema.users).values({ name: "Old name", email }).returning())[0];

  it("creates a profile, changes it, and leaves other people's alone", async () => {
    const [ann, bob] = [await addUser("ann@example.com"), await addUser("bob@example.com")];
    await saveProfile(ann.id, "Ann", ESSENTIALS);
    await saveProfile(bob.id, "Bob", ESSENTIALS);
    await saveProfile(ann.id, "Anna", { ...ESSENTIALS, birthYear: null, showBirthYear: true, timeZone: "Asia/Tokyo", theme: "midnight" });

    test.user = ann;
    expect(await getMyProfile()).toEqual({
      ...ESSENTIALS,
      birthYear: null,
      showBirthYear: true,
      hiddenFromFriendLists: false,
      timeZone: "Asia/Tokyo",
      theme: "midnight",
    });
    test.user = bob;
    expect(await getMyProfile()).toEqual({
      ...ESSENTIALS,
      showBirthYear: false,
      hiddenFromFriendLists: false,
      timeZone: "Europe/Athens",
      theme: "system",
    });
    test.user = null;
    expect(await getMyProfile()).toBeNull();
    const names = (await database.db.select().from(schema.users)).map(user => user.name).sort();
    expect(names).toEqual(["Anna", "Bob"]);
  });

  it("saves neither the name nor the profile when the date is impossible", async () => {
    const ann = await addUser("ann@example.com");
    await expect(saveProfile(ann.id, "Ann", { ...ESSENTIALS, birthDay: 31, birthMonth: 4 })).rejects.toThrow();
    expect((await database.db.select().from(schema.users))[0].name).toBe("Old name");
    expect(await database.db.select().from(schema.profiles)).toHaveLength(0);
  });

  it("disappears with the account", async () => {
    const ann = await addUser("ann@example.com");
    await saveProfile(ann.id, "Ann", ESSENTIALS);
    await database.db.delete(schema.users);
    expect(await database.db.select().from(schema.profiles)).toHaveLength(0);
  });
});
