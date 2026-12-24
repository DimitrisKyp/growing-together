// The promise of this app: the person a secret is about finds out nothing. Here Bob tries every page and every action, in
// a secret event, an open one and one Bob organises, and looks for a trace of what is hidden.
import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { eq, sql } from "drizzle-orm";
import * as schema from "@/db/schema";
import { dayIn, formatIsoDay } from "@/lib/calendar";
import { openTestDatabase } from "../tests/test-database";
import { allPages, callAction, createPerson, eventActions, signIn, type Person } from "./helpers";

test.describe.configure({ mode: "serial" });

// Words that appear nowhere else, so finding one is a leak.
const SECRET_TITLE = "Zebrafish";
const SECRET_TASK = "Flamingo";
const OPEN_HIDDEN_TASK = "Pelican";
const OWN_HIDDEN_TASK = "Ocelot";
const HIDDEN = [SECRET_TITLE, SECRET_TASK, OPEN_HIDDEN_TASK, OWN_HIDDEN_TASK];
const today = formatIsoDay(dayIn("Europe/Athens", new Date()));

let database: Awaited<ReturnType<typeof openTestDatabase>>;
let ann: Person, bob: Person, eve: Person, zoe: Person;
let secret: string, open: string, own: string;

test.beforeAll(async () => {
  database = await openTestDatabase();
  await database.db.execute(sql`truncate users, events, event_notices, event_history, rate_limits cascade`);
  [ann, bob, eve, zoe] = [
    await createPerson(database.db, "Ann"),
    await createPerson(database.db, "Bob"),
    await createPerson(database.db, "Eve"),
    await createPerson(database.db, "Zoe"),
  ];
  for (const [a, b] of [
    [ann, bob],
    [ann, eve],
    [ann, zoe],
    [bob, eve],
  ]) {
    const [userA, userB] = [a.id, b.id].sort();
    await database.db.insert(schema.friendships).values({ userA, userB });
  }
});
test.afterAll(() => database?.close());

async function pageOf(browser: Browser, person: Person): Promise<Page> {
  const context = await browser.newContext();
  await signIn(context, person);
  return context.newPage();
}

async function plan(page: Page, event: { title: string; who: string; type: "Secret" | "Open" }): Promise<string> {
  await page.goto("/en/events/new");
  await page.getByRole("checkbox", { name: event.who, exact: true }).check();
  await page.getByLabel("What are we celebrating?").selectOption("graduation");
  await page.getByLabel("Give it a name").fill(event.title);
  await page.getByLabel("When is it?").fill(today);
  if (event.who !== "Me") await page.getByRole("radio", { name: event.type }).check();
  await page.getByRole("button", { name: "Create event" }).click();
  await page.waitForURL(/\/events\/[0-9a-f-]{36}$/);
  return page.url().split("/").pop() as string;
}

async function addTask(page: Page, eventId: string, title: string) {
  await page.goto(`/en/events/${eventId}`);
  await page.getByLabel("Add a task").fill(title);
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: title })).toBeVisible();
}

async function invite(page: Page, eventId: string, names: string[]) {
  await page.goto(`/en/events/${eventId}/invite`);
  for (const name of names) await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Send invitations" }).click();
  await expect(page.getByRole("status").filter({ hasText: "invited" })).toBeVisible();
}

test("Ann plans a secret and an open event for Bob, and helps with the one Bob organises", async ({ browser }) => {
  const [annPage, bobPage, evePage] = [await pageOf(browser, ann), await pageOf(browser, bob), await pageOf(browser, eve)];
  secret = await plan(annPage, { title: SECRET_TITLE, who: "Bob", type: "Secret" });
  await addTask(annPage, secret, SECRET_TASK);
  // Eve accepts, and Zoe's invitation stays open.
  await invite(annPage, secret, ["Eve", "Zoe"]);
  await evePage.goto("/en");
  await evePage.getByRole("link", { name: "A secret event" }).click();
  await expect(evePage.getByRole("heading", { name: "Ann wants to tell you a secret" })).toBeVisible();
  expect(await evePage.content()).not.toContain(SECRET_TITLE);
  await evePage.getByRole("button", { name: "Accept and keep quiet" }).click();
  await expect(evePage.getByRole("heading", { name: SECRET_TITLE })).toBeVisible();

  open = await plan(annPage, { title: "Walrus", who: "Bob", type: "Open" });
  await addTask(annPage, open, OPEN_HIDDEN_TASK);

  own = await plan(bobPage, { title: "Hedgehog", who: "Me", type: "Open" });
  await invite(bobPage, own, ["Ann"]);
  await annPage.goto("/en");
  await annPage.getByRole("link", { name: "Hedgehog" }).click();
  await annPage.getByRole("button", { name: "Count me in" }).click();
  await expect(annPage.getByRole("heading", { name: "Hedgehog" })).toBeVisible();
  await addTask(annPage, own, OWN_HIDDEN_TASK);
});

const idsOf = async (table: typeof schema.eventTasks | typeof schema.eventInvitations | typeof schema.eventNotices) =>
  (await database.db.select({ id: table.id }).from(table)).map(({ id }) => id);

const cookieOf = ({ cookie }: Person) => ({ Cookie: `${cookie.name}=${cookie.value}` });

// As a visitor, as the app itself when it moves between pages, and as the app when it loads one in advance.
const VARIANTS: Record<string, string>[] = [
  {},
  { RSC: "1" },
  { RSC: "1", "Next-Router-Prefetch": "1" },
  { RSC: "1", "Next-Router-Prefetch": "1", "Next-Router-Segment-Prefetch": "/_tree" },
];

async function crawl(request: APIRequestContext, person: Person, paths: string[]) {
  const requests = paths.flatMap(path => VARIANTS.map(headers => ({ path, headers })));
  const answers: { path: string; status: number; text: string }[] = [];
  while (requests.length > 0) {
    const batch = requests.splice(0, 8).map(async ({ path, headers }) => {
      const response = await request.get(path, { headers: { ...headers, ...cookieOf(person) }, maxRedirects: 0 });
      return { path, status: response.status(), text: `${JSON.stringify(response.headers())}\n${await response.text()}` };
    });
    answers.push(...(await Promise.all(batch)));
  }
  return answers;
}

test("no page shows Bob anything hidden", async ({ request }) => {
  const ids = [secret, open, own, ann.id, randomUUID(), ...(await idsOf(schema.eventTasks)), ...(await idsOf(schema.eventInvitations))];
  const paths = allPages(ids);
  const answers = await crawl(request, bob, paths);
  for (const { path, status, text } of answers) {
    expect(status, path).toBeLessThan(500);
    for (const word of HIDDEN) expect(text.includes(word), `${word} in ${path}`).toBe(false);
    // The id alone would tell that there is something.
    if (!path.includes(secret)) expect(text.includes(secret), `the secret event's id in ${path}`).toBe(false);
  }
  // Otherwise this could pass because nothing was shown to anyone.
  const event = await crawl(request, ann, [`/en/events/${secret}`, `/en/events/${open}`, `/en/events/${own}`]);
  for (const word of HIDDEN) expect(event.some(({ text }) => text.includes(word))).toBe(true);
  expect(answers.some(({ path, text }) => path === `/en/events/${open}` && text.includes("Walrus"))).toBe(true);
});

// All the words in an answer. Next.js streams its parts in whatever order they are ready, cuts them at any place, and adds
// a random id to each, so two answers with the same content are never the same text.
function wordsOf(text: string, id: string): string {
  const streamed = [...text.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)]
    .map(([, part]) => JSON.parse(part) as string)
    .join("");
  const rest = text.replace(/self\.__next_f\.push\(\[1,"(?:[^"\\]|\\.)*"\]\)/g, " ");
  const words = `${rest} ${streamed}`
    .replaceAll(id, "THE_ID")
    .replace(/"(date|etag|content-length|x-nextjs-[\w-]*request-id)":"[^"]*"/g, "")
    // The random id, as it is and with a letter added for each part of the page's head.
    .replace(/(?<![\w-])[\w-]{21}[vm]?(?![\w-])/g, "")
    .match(/[\p{L}\p{N}_-]{4,}/gu);
  return [...new Set(words)].sort().join(" ");
}

test("the secret event answers Bob like one that doesn't exist", async ({ request }) => {
  const missing = randomUUID();
  const paths = (id: string) => allPages([id]).filter(path => path.includes(id));
  expect(paths(secret).length).toBeGreaterThan(10);
  for (const [index, path] of paths(secret).entries()) {
    // A clue would be there every time. Chance isn't, so a difference gets a few more tries.
    await expect(async () => {
      const [real, fake] = [await crawl(request, bob, [path]), await crawl(request, bob, [paths(missing)[index]])];
      for (const [variant, answer] of real.entries()) {
        expect(answer.status, path).toBe(fake[variant].status);
        expect(wordsOf(answer.text, secret), path).toBe(wordsOf(fake[variant].text, missing));
      }
    }).toPass({ timeout: 10_000, intervals: [50] });
  }
});

// Everything the database knows about an event.
async function everythingAbout(eventId: string) {
  const { events, eventPeople, eventTasks, eventInvitations, eventNotices, eventHistory } = schema;
  const { db } = database;
  return {
    events: await db.select().from(events).where(eq(events.id, eventId)),
    people: await db.select().from(eventPeople).where(eq(eventPeople.eventId, eventId)).orderBy(eventPeople.userId),
    tasks: await db.select().from(eventTasks).where(eq(eventTasks.eventId, eventId)).orderBy(eventTasks.id),
    invitations: await db.select().from(eventInvitations).where(eq(eventInvitations.eventId, eventId)).orderBy(eventInvitations.id),
    notices: await db.select().from(eventNotices).where(eq(eventNotices.eventId, eventId)).orderBy(eventNotices.id),
    history: await db.select().from(eventHistory).where(eq(eventHistory.id, eventId)),
  };
}

// Every event action, for one event and each id that could mean something.
async function tryEverything(request: APIRequestContext, eventId: string, skip: string[] = []) {
  const ids = [...(await idsOf(schema.eventTasks)), ...(await idsOf(schema.eventInvitations)), ann.id, bob.id, eve.id, zoe.id, eventId];
  const answers: { name: string; text: string }[] = [];
  for (const action of eventActions(eventId)) {
    if (skip.includes(action.name)) continue;
    for (const id of ids) {
      // Or the limit would refuse Bob, and hide that nothing else does.
      await database.db.delete(schema.rateLimits);
      const { status, text } = await callAction(request, bob, action, [
        ["locale", "en"],
        ["eventId", eventId],
        ["id", id],
        ["ids", id],
        ["people", zoe.id],
        ["people", bob.id],
        ["celebrants", bob.id],
        ["occasion", "other"],
        ["visibility", "open"],
        ["title", "Nosy"],
        ["day", "2027-01-01"],
        ["rsvp", "going"],
        ["done", "true"],
        ["show", "false"],
        ["hide", "on"],
      ]);
      expect(status, action.name).toBeLessThan(500);
      answers.push({ name: action.name, text });
    }
  }
  return answers;
}

test("no action lets Bob see or change the secret event", async ({ request }) => {
  const before = await everythingAbout(secret);
  const answers = await tryEverything(request, secret);
  expect(await everythingAbout(secret)).toEqual(before);
  for (const { name, text } of answers) for (const word of HIDDEN) expect(text.includes(word), `${word} from ${name}`).toBe(false);
  expect(new Set(answers.map(({ name }) => name)).size).toBeGreaterThan(18);
  // Bob's own events, made by createEventAction, prove that the requests are real ones.
  const nosy = await database.db.select().from(schema.events).where(eq(schema.events.title, "Nosy"));
  expect(nosy.length).toBeGreaterThan(0);
  await database.db.delete(schema.events).where(eq(schema.events.title, "Nosy"));
});

test("the same requests do work for Ann", async ({ request }) => {
  const [task] = (await everythingAbout(secret)).tasks;
  const call = async (name: string, fields: [string, string][]) => {
    const action = eventActions(secret).find(candidate => candidate.name === name);
    if (!action) throw new Error(`There is no ${name}`);
    await callAction(request, ann, action, [["locale", "en"], ["eventId", secret], ...fields]);
  };
  await call("setTaskDoneAction", [
    ["id", task.id],
    ["done", "true"],
  ]);
  await call("makeAdminAction", [["id", eve.id]]);
  await call("addTaskAction", [["title", "Balloons"]]);
  const after = await everythingAbout(secret);
  expect(after.tasks.find(({ id }) => id === task.id)?.doneAt).not.toBeNull();
  expect(after.people.find(({ userId }) => userId === eve.id)?.role).toBe("admin");
  expect(after.tasks.map(({ title }) => title).sort()).toEqual(["Balloons", SECRET_TASK]);
});

test("in an open event, Bob can take part but not manage it, nor touch hidden tasks", async ({ request }) => {
  const before = await everythingAbout(open);
  const answers = await tryEverything(request, open);
  for (const { name, text } of answers) for (const word of HIDDEN) expect(text.includes(word), `${word} from ${name}`).toBe(false);
  const after = await everythingAbout(open);
  expect(after.events).toEqual(before.events);
  expect(after.invitations).toEqual(before.invitations);
  expect(after.people.map(({ userId, role }) => [userId, role])).toEqual(before.people.map(({ userId, role }) => [userId, role]));
  expect(after.tasks.filter(({ title }) => title === OPEN_HIDDEN_TASK)).toEqual(before.tasks);
  expect(after.people.find(({ userId }) => userId === bob.id)?.rsvp).toBe("going");
});

test("in Bob's own event, being the admin doesn't show the hidden tasks either", async ({ request }) => {
  const before = await everythingAbout(own);
  expect(before.people.find(({ userId }) => userId === bob.id)?.role).toBe("admin");
  // These end the event or take Ann out of it, which Bob may do. The hidden task would be gone or released for a good reason.
  const answers = await tryEverything(request, own, ["cancelEventAction", "completeEventAction", "removePersonAction"]);
  for (const { name, text } of answers) for (const word of HIDDEN) expect(text.includes(word), `${word} from ${name}`).toBe(false);
  const after = await everythingAbout(own);
  expect(after.tasks.filter(({ title }) => title === OWN_HIDDEN_TASK)).toEqual(before.tasks);
});

test("nothing was sent to Bob about the secret, until Ann reveals it", async ({ browser, request }) => {
  const newsForBob = async () => (await everythingAbout(secret)).notices.filter(({ userId }) => userId === bob.id).map(({ kind }) => kind);
  expect(await newsForBob()).toEqual([]);

  const annPage = await pageOf(browser, ann);
  await annPage.goto(`/en/events/${secret}/manage`);
  await annPage.getByRole("button", { name: "It's done, reveal it" }).click();
  await expect(annPage.getByText("Everything here is deleted on")).toBeVisible();
  expect(await newsForBob()).toEqual(["revealed"]);

  const bobPage = await pageOf(browser, bob);
  await bobPage.goto("/en");
  await bobPage.getByRole("link", { name: SECRET_TITLE }).first().click();
  await expect(bobPage.getByText("Surprise!")).toBeVisible();
  await expect(bobPage.getByRole("heading", { name: "Who planned this" })).toBeVisible();

  // Bob now sees the event, but still not what was on the checklist, and can't change anything.
  const answers = await crawl(request, bob, allPages([secret]));
  for (const { path, text } of answers)
    for (const word of [SECRET_TASK, "Balloons"]) expect(text.includes(word), `${word} in ${path}`).toBe(false);
  const before = await everythingAbout(secret);
  await tryEverything(request, secret, ["dismissNoticesAction"]);
  expect(await everythingAbout(secret)).toEqual(before);
});
