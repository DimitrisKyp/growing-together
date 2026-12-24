import { describe, expect, it } from "vitest";
import { dayIn, nextOccurrence } from "@/lib/calendar";
import { readDateForm, specialDateInput } from "@/lib/date-rules";
import { formatDay } from "@/lib/format-day";

describe("nextOccurrence", () => {
  const next = (day: number, month: number, [year, m, d]: [number, number, number]) => {
    const { date, daysAway } = nextOccurrence(day, month, { year, month: m, day: d });
    return [`${date.year}-${date.month}-${date.day}`, daysAway];
  };
  it.each([
    ["today", 24, 12, [2026, 12, 24], "2026-12-24", 0],
    ["tomorrow", 25, 12, [2026, 12, 24], "2026-12-25", 1],
    ["over New Year", 1, 1, [2026, 12, 31], "2027-1-1", 1],
    ["yesterday, so next year", 23, 12, [2026, 12, 24], "2027-12-23", 364],
    ["across a leap day", 1, 3, [2028, 2, 28], "2028-3-1", 2],
    ["across the clocks changing", 1, 4, [2027, 3, 27], "2027-4-1", 5],
    ["29 February in a leap year", 29, 2, [2028, 2, 1], "2028-2-29", 28],
    ["29 February in another year", 29, 2, [2027, 2, 1], "2027-2-28", 27],
    ["29 February, the day after it was celebrated", 29, 2, [2027, 3, 1], "2028-2-29", 365],
  ] as const)("%s", (_name, day, month, today, date, daysAway) => {
    expect(next(day, month, [...today])).toEqual([date, daysAway]);
  });
});

describe("dayIn", () => {
  it("knows that Greece is already in the next day", () => {
    const lateEvening = new Date("2026-12-31T22:30:00Z");
    expect(dayIn("UTC", lateEvening)).toEqual({ year: 2026, month: 12, day: 31 });
    expect(dayIn("Europe/Athens", lateEvening)).toEqual({ year: 2027, month: 1, day: 1 });
  });
});

it("formatDay writes the day itself, wherever the server is", () => {
  expect(formatDay("en", { day: 29, month: 2 })).toBe("February 29");
  expect(formatDay("el", { day: 1, month: 3 })).toBe("1 Μαρτίου");
  expect(formatDay("en", { day: 1, month: 3, year: 1987 }, true)).toBe("March 1, 1987");
});

describe("the date form", () => {
  const parse = (values: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) data.set(name, value);
    return specialDateInput.safeParse(readDateForm(data));
  };

  it("ignores a title for a name day, and needs one for anything else", () => {
    expect(parse({ kind: "name_day", title: "left over", day: "23", month: "4" }).data).toMatchObject({ title: null });
    expect(parse({ kind: "custom", title: " Anniversary ", day: "29", month: "2" }).data).toMatchObject({ title: "Anniversary" });
    expect(parse({ kind: "custom", title: "  ", day: "1", month: "2" }).success).toBe(false);
  });

  it.each([
    { kind: "name_day", day: "31", month: "4" },
    { kind: "name_day", day: "30", month: "2" },
    { kind: "name_day", day: "", month: "1" },
    { kind: "birthday", day: "1", month: "1" },
  ])("rejects %o", values => {
    expect(parse(values).success).toBe(false);
  });
});
