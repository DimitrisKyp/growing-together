import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { routing } from "@/i18n/routing";

type Messages = { [key: string]: string | Messages };

function flatten(messages: Messages, prefix = ""): [string, string][] {
  return Object.entries(messages).flatMap(([key, value]) =>
    typeof value === "string" ? [[prefix + key, value] as [string, string]] : flatten(value, `${prefix}${key}.`),
  );
}

const load = (locale: string) => new Map(flatten(JSON.parse(readFileSync(`messages/${locale}.json`, "utf8"))));
// The names in "{name}" and "{count, plural, ...}". Not the texts inside a plural, such as "=1 {Tomorrow}".
const placeholders = (text = "") =>
  [...new Set([...text.matchAll(/(?<!(?:=\d+|zero|one|two|few|many|other)\s*)\{\s*(\w+)\s*[,}]/g)].map(match => match[1]))].sort();

const source = load(routing.defaultLocale);

describe("translations", () => {
  it("has one file per language", () => {
    expect(readdirSync("messages").sort()).toEqual(routing.locales.map(locale => `${locale}.json`).sort());
  });

  describe.each(routing.locales)("%s", locale => {
    const messages = load(locale);

    it("has the same keys as the default language", () => {
      expect([...messages.keys()].sort()).toEqual([...source.keys()].sort());
    });

    it("has no empty texts", () => {
      expect([...messages].filter(([, text]) => !text.trim())).toEqual([]);
    });

    it("uses the same placeholders", () => {
      for (const [key, text] of source) expect(placeholders(messages.get(key)), key).toEqual(placeholders(text));
    });
  });
});
