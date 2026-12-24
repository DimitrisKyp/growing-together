import { createHmac, randomBytes } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";
import type { APIRequestContext, BrowserContext } from "@playwright/test";
import * as schema from "@/db/schema";
import type { openTestDatabase } from "../tests/test-database";
import { AUTH_SECRET, BASE_URL } from "./server";

type Database = Awaited<ReturnType<typeof openTestDatabase>>["db"];
export type Person = { id: string; name: string; cookie: { name: string; value: string } };

// Somebody who finished onboarding and is signed in. The session is written directly, because signing in has its own tests.
export async function createPerson(db: Database, name: string): Promise<Person> {
  const [{ id }] = await db
    .insert(schema.users)
    .values({ name, email: `${name.toLowerCase()}@example.com`, emailVerified: true })
    .returning();
  await db.insert(schema.profiles).values({ userId: id, birthDay: 1, birthMonth: 1, language: "en", roastLevel: "off" });
  const token = randomBytes(24).toString("hex");
  await db.insert(schema.sessions).values({ userId: id, token, expiresAt: new Date(Date.now() + 60 * 60 * 1000) });
  const signature = createHmac("sha256", AUTH_SECRET).update(token).digest("base64");
  return { id, name, cookie: { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${signature}`) } };
}

export async function signIn(context: BrowserContext, { cookie }: Person) {
  await context.addCookies([{ ...cookie, url: BASE_URL, httpOnly: true }]);
}

// Every page of the app, read from disk, so a new page is tested without anyone remembering to add it here.
export function allPages(ids: string[]): string[] {
  return globSync("src/app/**/page.tsx").flatMap(file => {
    const route = file
      .replaceAll("\\", "/")
      .replace(/^src\/app/, "")
      .replace(/\/page\.tsx$/, "")
      .replace(/\/\([^)]+\)/g, "");
    const parameters = route.match(/\[[^\]]+\]/g) ?? [];
    if (parameters.some(name => name !== "[locale]" && name !== "[id]")) throw new Error(`Teach this test about ${route}`);
    return ["en", "el"].flatMap(locale => {
      const path = route.replace("[locale]", locale);
      return path.includes("[id]") ? ids.map(id => path.replaceAll("[id]", id)) : [path];
    });
  });
}

export type Action = { id: string; name: string; page: string; hasState: boolean };

// Every Server Action about events, from the build itself. Each one is an address that anybody can send anything to,
// whether or not a button for it is on their page.
export function eventActions(eventId: string): Action[] {
  const file = ".next/server/server-reference-manifest.json";
  if (!existsSync(file)) throw new Error("Run npm run build first");
  const manifest = JSON.parse(readFileSync(file, "utf8")) as {
    node: Record<string, { filename: string; exportedName: string; workers: Record<string, unknown> }>;
  };
  return Object.entries(manifest.node).flatMap(([id, { filename, exportedName, workers }]) => {
    if (!/src\/lib\/event-[\w-]*actions\.ts$/.test(filename)) return [];
    const page = Object.keys(workers)[0]
      .replace(/^app/, "")
      .replace(/\/page$/, "")
      .replace(/\/\([^)]+\)/g, "")
      .replace("[locale]", "en")
      .replace("[id]", eventId);
    // Forms with messages also send their last state: (state, data) instead of (data).
    const hasState = new RegExp(`function ${exportedName}\\(\\s*_?state`).test(readFileSync(filename, "utf8"));
    return [{ id, name: exportedName, page, hasState }];
  });
}

// Calls a Server Action the way React does, but with any values we like.
export async function callAction(request: APIRequestContext, person: Person, action: Action, fields: [string, string][]) {
  const form = new FormData();
  for (const [name, value] of fields) form.append(`_1_${name}`, value);
  form.append("0", JSON.stringify(action.hasState ? [{ status: "idle" }, "$K1"] : ["$K1"]));
  const response = await request.post(action.page, {
    multipart: form,
    maxRedirects: 0,
    headers: {
      Accept: "text/x-component",
      "Next-Action": action.id,
      Origin: BASE_URL,
      Cookie: `${person.cookie.name}=${person.cookie.value}`,
    },
  });
  return { status: response.status(), text: `${JSON.stringify(response.headers())}\n${await response.text()}` };
}
