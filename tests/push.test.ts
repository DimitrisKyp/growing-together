import { sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { isPushEndpoint, subscriptionInput } from "@/lib/push-rules";
import { openTestDatabase } from "./test-database";

const test = vi.hoisted(() => ({ db: undefined as unknown, send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({
  env: { BETTER_AUTH_URL: "http://localhost:3000", VAPID_PUBLIC_KEY: "B".repeat(87), VAPID_PRIVATE_KEY: "p".repeat(43) },
}));
vi.mock("web-push", async original => ({ ...(await original<typeof import("web-push")>()), sendNotification: test.send }));
vi.mock("@/db", () => ({
  get db() {
    return test.db;
  },
}));

const device = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: "B".repeat(87), auth: "a".repeat(22) },
});

describe("the subscription a browser sends", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://db5p.notify.windows.com/w/?token=abc",
  ])("accepts %s", endpoint => {
    expect(isPushEndpoint(endpoint)).toBe(true);
  });

  it.each([
    "http://fcm.googleapis.com/abc",
    "https://localhost/abc",
    "https://169.254.169.254/latest/meta-data",
    "https://fcm.googleapis.com.evil.com/abc",
    "https://evil.com/fcm.googleapis.com",
    "https://evilpush.apple.com/abc",
    "https://fcm.googleapis.com:8443/abc",
    "https://user:pass@fcm.googleapis.com/abc",
    "https://fcm.googleapis.com@evil.com/abc",
    "file:///etc/passwd",
    "",
  ])("refuses to call %s", endpoint => {
    expect(isPushEndpoint(endpoint)).toBe(false);
  });

  it("needs keys of the right length", () => {
    expect(subscriptionInput.safeParse(device("a")).success).toBe(true);
    expect(subscriptionInput.safeParse({ ...device("a"), keys: { p256dh: "short", auth: "short" } }).success).toBe(false);
    expect(subscriptionInput.safeParse(null).success).toBe(false);
  });
});

describe("devices", () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let push: typeof import("@/lib/push");
  let WebPushError: (typeof import("web-push"))["WebPushError"];
  let ann: string;
  let bob: string;
  const MESSAGE = { title: "Hi", body: "There", path: "/en" };
  const sentTo = () => test.send.mock.calls.map(([subscription]) => subscription.endpoint.split("/").at(-1)).sort();

  beforeAll(async () => {
    database = await openTestDatabase();
    test.db = database.db;
    push = await import("@/lib/push");
    ({ WebPushError } = await import("web-push"));
  }, 60_000);
  afterAll(() => database?.close());
  beforeEach(async () => {
    test.send.mockReset().mockResolvedValue({});
    await database.db.execute(sql`truncate users cascade`);
    const people = ["Ann", "Bob"].map(name => ({ name, email: `${name}@example.com` }));
    [ann, bob] = (await database.db.insert(schema.users).values(people).returning()).map(user => user.id);
  });

  const signIn = async (userId: string, expiresAt = new Date(Date.now() + 60_000)) => {
    const values = { userId, expiresAt, token: crypto.randomUUID() };
    return (await database.db.insert(schema.sessions).values(values).returning())[0].id;
  };

  it("sends to all of one person's devices, or to a single one", async () => {
    const [phone, laptop, other] = [await signIn(ann), await signIn(ann), await signIn(bob)];
    await push.saveSubscription(phone, device("phone"));
    await push.saveSubscription(laptop, device("laptop"));
    await push.saveSubscription(other, device("other"));
    expect(await push.sendPush({ userId: ann }, MESSAGE)).toBe(2);
    expect(sentTo()).toEqual(["laptop", "phone"]);
    test.send.mockClear();
    expect(await push.sendPush({ sessionId: phone }, MESSAGE)).toBe(1);
    expect(sentTo()).toEqual(["phone"]);
  });

  it("stops when the session ends, by signing out or by running out", async () => {
    const [signedOut, expired] = [await signIn(ann), await signIn(ann, new Date(Date.now() - 1000))];
    await push.saveSubscription(signedOut, device("signed-out"));
    await push.saveSubscription(expired, device("expired"));
    await database.db.delete(schema.sessions).where(sql`id = ${signedOut}`);
    expect(await push.sendPush({ userId: ann }, MESSAGE)).toBe(0);
    expect(test.send).not.toHaveBeenCalled();
  });

  it("gives a shared device to whoever turned notifications on last", async () => {
    const [first, second] = [await signIn(ann), await signIn(bob)];
    await push.saveSubscription(first, device("shared"));
    await push.saveSubscription(second, device("shared"));
    expect(await push.sendPush({ userId: ann }, MESSAGE)).toBe(0);
    expect(await push.sendPush({ userId: bob }, MESSAGE)).toBe(1);
  });

  it("replaces a device's old address, and can turn it off", async () => {
    const phone = await signIn(ann);
    await push.saveSubscription(phone, device("old"));
    await push.saveSubscription(phone, device("new"));
    expect(await push.getSubscribedEndpoint(phone)).toBe(device("new").endpoint);
    await push.deleteSubscription(phone);
    expect(await push.getSubscribedEndpoint(phone)).toBeNull();
  });

  it("forgets a device that is gone, keeps one that failed for now, and logs no addresses", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const [gone, busy, fine] = [await signIn(ann), await signIn(ann), await signIn(ann)];
    await push.saveSubscription(gone, device("gone"));
    await push.saveSubscription(busy, device("busy"));
    await push.saveSubscription(fine, device("fine"));
    test.send.mockImplementation(async ({ endpoint }: { endpoint: string }) => {
      if (endpoint.endsWith("gone")) throw new WebPushError("", 410, {}, "", endpoint);
      if (endpoint.endsWith("busy")) throw new WebPushError("", 503, {}, "", endpoint);
    });
    expect(await push.sendPush({ userId: ann }, MESSAGE)).toBe(1);
    expect(await push.getSubscribedEndpoint(gone)).toBeNull();
    expect(await push.getSubscribedEndpoint(busy)).not.toBeNull();
    expect(JSON.stringify(log.mock.calls)).not.toContain("/fcm/send/");
    log.mockRestore();
  });
});
