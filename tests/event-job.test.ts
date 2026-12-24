import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { openTestDatabase } from "./test-database";

const SECRET = "s".repeat(32);
const test = vi.hoisted(() => ({ db: undefined as unknown, sendEmail: vi.fn(), env: {} as Record<string, string | undefined> }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ env: test.env }));
vi.mock("@/lib/email", () => ({ sendEmail: test.sendEmail }));
vi.mock("@/lib/push", () => ({ sendPush: async () => 0 }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let job: typeof import("@/lib/event-job");
let lib: typeof import("@/lib/event-changes");
let create: typeof import("@/lib/events").createEvent;
let runJob: typeof import("@/lib/job-route").runJob;
let [ann, bob, eve]: string[] = [];
const { events, eventNotices, users } = schema;
beforeAll(async () => {
  database = await openTestDatabase();
  test.db = database.db;
  ({ createEvent: create } = await import("@/lib/events"));
  lib = await import("@/lib/event-changes");
  job = await import("@/lib/event-job");
  ({ runJob } = await import("@/lib/job-route"));
}, 60_000);
afterAll(() => database?.close());

beforeEach(async () => {
  Object.assign(test.env, { BETTER_AUTH_URL: "https://example.org", BETTER_AUTH_SECRET: SECRET, CRON_SECRET: SECRET, ALERT_EMAIL: "" });
  test.sendEmail.mockReset().mockResolvedValue(undefined);
  await database.db.execute(sql`truncate users, events, event_notices, event_history, rate_limits cascade`);
  const people = ["Ann", "Bob", "Eve"].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }));
  [ann, bob, eve] = (await database.db.insert(users).values(people).returning()).map(user => user.id);
  const profile = { birthDay: 1, birthMonth: 1, language: "en", roastLevel: "mild" } as const;
  await database.db.insert(schema.profiles).values([ann, bob, eve].map(userId => ({ userId, ...profile })));
  const [userA, userB] = [ann, bob].sort();
  await database.db.insert(schema.friendships).values({ userA, userB });
});

// Ann plans a secret for Bob, and Eve is a member. The 1st of June 2026, in Athens (UTC+3).
async function plan(day = "2026-06-01") {
  const input = { title: "Party", occasion: "other", day, visibility: "secret", celebrants: [bob] } as const;
  const result = await create(ann, { ...input, celebrants: [bob] }, "Europe/Athens");
  if (result.status !== "created") throw new Error(result.status);
  await database.db.insert(schema.eventPeople).values({ eventId: result.id, visibility: "secret", userId: eve, role: "member" });
  return result.id;
}
const left = async () => (await database.db.select().from(events)).length;
const sentTo = () => test.sendEmail.mock.calls.map(([email]) => email.to);

describe("asking what happened", () => {
  it("asks only the admins, in the daytime, on the first, fourth and seventh day after", async () => {
    await plan();
    const asked: string[] = [];
    for (let hour = 0; hour < 9 * 24; hour++) {
      const now = new Date(Date.UTC(2026, 5, 1, hour));
      if ((await job.runEventJob(now)).asked > 0) asked.push(now.toISOString().slice(0, 13));
    }
    expect(asked).toEqual(["2026-06-02T06", "2026-06-05T06", "2026-06-08T06"]);
    expect(sentTo()).toEqual(["ann@example.com", "ann@example.com", "ann@example.com"]);
  });

  it("starts again when the event is moved, and only the last question stays", async () => {
    const id = await plan();
    await job.runEventJob(new Date("2026-06-02T08:00:00Z"));
    await job.runEventJob(new Date("2026-06-05T08:00:00Z"));
    expect(await database.db.select().from(eventNotices)).toHaveLength(1);
    await lib.changeDay(ann, id, "2099-07-01", new Date("2026-06-05T09:00:00Z"));
    expect((await database.db.select().from(eventNotices)).map(notice => notice.kind)).toEqual(["postponed"]);
    expect((await job.runEventJob(new Date("2099-07-02T08:00:00Z"))).asked).toBe(1);
  });

  it("asks once when two runs overlap", async () => {
    await plan();
    const now = new Date("2026-06-02T08:00:00Z");
    const runs = await Promise.all([job.runEventJob(now), job.runEventJob(now), job.runEventJob(now)]);
    expect(runs.reduce((sum, run) => sum + run.asked, 0)).toBe(1);
    expect(sentTo()).toEqual(["ann@example.com"]);
  });
});

describe("deleting", () => {
  it("deletes an event nobody completed when the seventh day is over, without a trace", async () => {
    await plan();
    await job.runEventJob(new Date("2026-06-08T20:59:00Z"));
    expect(await left()).toBe(1);
    expect(await job.runEventJob(new Date("2026-06-08T21:00:00Z"))).toMatchObject({ deleted: 1, late: 0, failed: 0 });
    for (const table of [events, schema.eventPeople, eventNotices, schema.eventHistory]) {
      expect(await database.db.select().from(table)).toEqual([]);
    }
  });

  it("deletes a completed one after 24 hours, and keeps its summary", async () => {
    const id = await plan();
    await lib.completeEvent(ann, id, new Date("2026-06-01T20:00:00Z"));
    await job.runEventJob(new Date("2026-06-02T19:59:00Z"));
    expect(await left()).toBe(1);
    await job.runEventJob(new Date("2026-06-02T20:00:00Z"));
    expect(await left()).toBe(0);
    expect(await database.db.select().from(schema.eventHistory)).toHaveLength(1);
    // Until nobody is left who took part.
    await database.db.delete(users);
    await job.runEventJob(new Date("2026-06-02T21:00:00Z"));
    expect(await database.db.select().from(schema.eventHistory)).toEqual([]);
  });

  it("deletes a cancelled one at once, and the news about it after a week", async () => {
    await lib.cancelEvent(ann, await plan("2099-07-01"));
    expect(await job.runEventJob()).toMatchObject({ deleted: 1, late: 0 });
    expect(await database.db.select().from(eventNotices)).toHaveLength(2);
    await job.runEventJob(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000 + 60_000));
    expect(await database.db.select().from(eventNotices)).toEqual([]);
  });

  it("leaves alone what isn't due", async () => {
    await plan("2099-07-01");
    expect(await job.runEventJob()).toEqual({ asked: 0, deleted: 0, late: 0, sent: 0, failed: 0 });
    expect(await left()).toBe(1);
  });
});

describe("when something goes wrong", () => {
  const call = (run: Parameters<typeof runJob>[2], secret = SECRET) =>
    runJob(new Request("https://example.org", { method: "POST", headers: { Authorization: `Bearer ${secret}` } }), "events", run);
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    test.env.ALERT_EMAIL = "owner@example.com";
  });

  it("notices that it hasn't run for hours", async () => {
    await plan();
    const now = new Date("2026-06-09T01:00:00Z");
    const response = await call(() => job.runEventJob(now));
    expect(await response.json()).toMatchObject({ deleted: 1, late: 1 });
    expect(sentTo()).toEqual(["owner@example.com"]);
  });

  it("sends one alert a day, without any details from the database", async () => {
    const crash = () => Promise.reject(new Error("Bob's party"));
    expect((await call(crash)).status).toBe(500);
    await call(crash);
    expect(sentTo()).toEqual(["owner@example.com"]);
    expect(JSON.stringify(test.sendEmail.mock.calls)).not.toContain("Bob");
  });

  it("stays quiet when all is well, and does nothing without the secret", async () => {
    const run = vi.fn(async () => ({ failed: 0, late: 0 }));
    expect((await call(run)).status).toBe(200);
    expect((await call(run, "wrong")).status).toBe(401);
    test.env.CRON_SECRET = undefined;
    expect((await call(run)).status).toBe(404);
    expect(run).toHaveBeenCalledTimes(1);
    expect(sentTo()).toEqual([]);
  });

  it("doesn't let one event's problem stop the others", async () => {
    const [broken] = [await plan(), await plan()];
    await database.db.execute(sql`create function test_fail() returns trigger language plpgsql as $$ begin raise exception 'no'; end $$`);
    await database.db.execute(
      sql.raw(`create trigger test_fail before delete on events for each row when (old.id = '${broken}') execute function test_fail()`),
    );
    try {
      expect(await job.runEventJob(new Date("2026-06-08T21:00:00Z"))).toMatchObject({ deleted: 1, failed: 1 });
      expect(await database.db.select().from(events).where(eq(events.id, broken))).toHaveLength(1);
    } finally {
      await database.db.execute(sql`drop trigger test_fail on events`);
      await database.db.execute(sql`drop function test_fail()`);
    }
  });
});
