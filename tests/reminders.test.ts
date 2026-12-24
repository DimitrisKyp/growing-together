import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { hasJobSecret } from "@/lib/job-secret";
import { reminderMessage } from "@/lib/reminder-message";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown, email: vi.fn(), push: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: { BETTER_AUTH_URL: "https://app.example.com" } }));
vi.mock("@/lib/email", () => ({ sendEmail: test.email }));
vi.mock("@/lib/push", () => ({ sendPush: test.push }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

it("hasJobSecret accepts only the exact secret", () => {
  expect(hasJobSecret("Bearer right", "right")).toBe(true);
  for (const wrong of [null, "", "right", "Bearer ", "Bearer wrong", "Bearer right "]) expect(hasJobSecret(wrong, "right")).toBe(false);
});

describe("the message", () => {
  const bob = { friend: { name: "Bob" }, kind: "birthday", title: null, daysAway: 0, turns: null } as const;

  it("has one date in the title, in the reader's language", () => {
    expect(reminderMessage("en", [bob], "https://app.example.com").push).toMatchObject({ title: "Bob: birthday today", path: "/en" });
    expect(reminderMessage("el", [{ ...bob, daysAway: 7, turns: 40 }], "https://app.example.com").push.title).toBe(
      "Bob: γενέθλια σε 7 ημέρες (κλείνει τα 40)",
    );
  });

  it("lists several dates, all in the email and the first few in the notification", () => {
    const { push, email } = reminderMessage("en", Array(6).fill(bob), "https://app.example.com");
    expect(push.title).toBe("6 dates to remember");
    expect(push.body.split("\n")).toHaveLength(5);
    expect(push.body).toContain("And 2 more");
    expect(email.text.match(/Bob: birthday today/g)).toHaveLength(6);
    expect(email.text).toContain("https://app.example.com/en/reminders");
  });

  it("can't carry a link that somebody put in a name or a title", () => {
    const date = { ...bob, friend: { name: "evil.com" }, kind: "custom", title: "https://prize.com" } as const;
    expect(JSON.stringify(reminderMessage("en", [date], "https://app.example.com"))).not.toMatch(/evil\.com|prize\.com/);
  });
});

describe("the job", () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let sendReminders: (typeof import("@/lib/reminders"))["sendReminders"];
  let ann: string;
  let bob: string;
  // 10:00 in Athens, 03:00 in New York.
  const morning = new Date("2026-12-24T08:00:00Z");
  const later = (minutes: number) => new Date(morning.getTime() + minutes * 60_000);

  beforeAll(async () => {
    database = await openTestDatabase();
    test.db = database.db;
    ({ sendReminders } = await import("@/lib/reminders"));
  }, 60_000);
  afterAll(() => database?.close());

  // Ann and Bob are friends. Bob's birthday is today; Ann's is months away.
  beforeEach(async () => {
    test.email.mockReset().mockResolvedValue(undefined);
    test.push.mockReset().mockResolvedValue(0);
    await database.db.execute(sql`truncate users cascade`);
    const people = ["Ann", "Bob"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
    [ann, bob] = (await database.db.insert(schema.users).values(people).returning()).map(user => user.id);
    const shared = { language: "en", roastLevel: "mild" } as const;
    await database.db.insert(schema.profiles).values([
      { userId: ann, birthDay: 1, birthMonth: 6, ...shared },
      { userId: bob, birthDay: 24, birthMonth: 12, ...shared },
    ]);
    const [userA, userB] = [ann, bob].sort();
    await database.db.insert(schema.friendships).values({ userA, userB });
  });
  const emails = () => test.email.mock.calls.map(([email]) => `${email.to} | ${email.subject}`);

  it("tells friends, not the person themselves, and only once a day", async () => {
    expect(await sendReminders(morning)).toEqual({ sent: 1, failed: 0, finished: true });
    expect(emails()).toEqual(["ann@example.com | Bob: birthday today"]);
    expect(await sendReminders(morning)).toMatchObject({ sent: 0 });
    expect(await sendReminders(later(180))).toMatchObject({ sent: 0 });
    expect(emails()).toHaveLength(1);
  });

  it("sends once even when five runs start at the same moment", async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => sendReminders(morning)));
    expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(1);
    expect(emails()).toHaveLength(1);
  });

  it("reminds a week before and on the day, and not in between", async () => {
    const days = [17, 18, 21, 23, 24, 25];
    for (const day of days) await sendReminders(new Date(`2026-12-${day}T08:00:00Z`));
    expect(emails()).toEqual(["ann@example.com | Bob: birthday in 7 days", "ann@example.com | Bob: birthday today"]);
  });

  it("uses the reader's own day and waits for their morning", async () => {
    await database.db.update(schema.profiles).set({ timeZone: "America/New_York" });
    expect(await sendReminders(morning)).toMatchObject({ sent: 0 });
    // 21:00 in New York, still the 24th there: too late to disturb anyone.
    expect(await sendReminders(new Date("2026-12-25T02:00:00Z"))).toMatchObject({ sent: 0 });
    expect(await sendReminders(new Date("2026-12-24T14:00:00Z"))).toMatchObject({ sent: 1 });
  });

  it("uses email only for people without a device that takes notifications", async () => {
    test.push.mockResolvedValue(1);
    expect(await sendReminders(morning)).toMatchObject({ sent: 1 });
    expect(test.push).toHaveBeenCalledWith({ userId: ann }, expect.objectContaining({ title: "Bob: birthday today" }));
    expect(test.email).not.toHaveBeenCalled();
  });

  it("tries again after a failure, but not at once and not for ever", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    test.email.mockRejectedValue(new Error("Resend is down"));
    expect(await sendReminders(morning)).toMatchObject({ sent: 0, failed: 1 });
    expect(await sendReminders(later(5))).toMatchObject({ failed: 0 });
    expect(await sendReminders(later(60))).toMatchObject({ failed: 1 });
    test.email.mockResolvedValue(undefined);
    expect(await sendReminders(later(120))).toMatchObject({ sent: 1 });
    expect(await sendReminders(later(180))).toMatchObject({ sent: 0, failed: 0 });

    await database.db.delete(schema.reminderDeliveries);
    test.email.mockReset().mockRejectedValue(new Error("Resend is down"));
    for (let hour = 0; hour < 8; hour++) await sendReminders(later(hour * 60));
    expect(test.email).toHaveBeenCalledTimes(3);
    log.mockRestore();
  });

  it("one person's failure doesn't cost the others their reminder", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await database.db.update(schema.profiles).set({ birthDay: 24, birthMonth: 12 });
    test.email.mockImplementation(async ({ to }: { to: string }) => {
      if (to.startsWith("ann")) throw new Error("no such address");
    });
    expect(await sendReminders(morning)).toMatchObject({ sent: 1, failed: 1 });
    log.mockRestore();
  });

  it("deletes old rows", async () => {
    await sendReminders(morning);
    await sendReminders(new Date("2027-02-10T08:00:00Z"));
    expect(await database.db.select().from(schema.reminderDeliveries)).toHaveLength(0);
  });
});
