import { describe, expect, it } from "vitest";
import { dayIn, nextOccurrence } from "@/lib/calendar";
import { feastDate, type Feast } from "@/lib/easter";
import { DEFAULT_TIME_ZONE, isTimeZone, timeZoneGroups } from "@/lib/time-zone";
import { readDateForm, specialDateInput } from "@/lib/date-rules";
import { formatDay } from "@/lib/format-day";

describe("nextOccurrence", () => {
  const next = (day: number, month: number, [year, m, d]: [number, number, number]) => {
    const { date, daysAway } = nextOccurrence({ day, month }, { year, month: m, day: d });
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

describe("name days that move with Easter", () => {
  const on = (feast: Feast, year: number) => {
    const { month, day } = feastDate(feast, year);
    return `${day}/${month}`;
  };

  it.each([
    [2024, "5/5"],
    [2025, "20/4"],
    [2026, "12/4"],
    [2027, "2/5"],
    [2028, "16/4"],
    [2029, "8/4"],
    [2030, "28/4"],
  ])("Easter %i is on %s", (year, expected) => {
    expect(on("easter", year)).toBe(expected);
  });

  it("is a Sunday in every year, and never before 4 April or after 10 May", () => {
    for (let year = 1950; year < 2100; year++) {
      const { month, day } = feastDate("easter", year);
      const date = new Date(Date.UTC(year, month - 1, day));
      expect(date.getUTCDay(), String(year)).toBe(0);
      expect(month * 100 + day).toBeGreaterThanOrEqual(404);
      expect(month * 100 + day).toBeLessThanOrEqual(510);
    }
  });

  it("St George and St Mark only move when Easter is late", () => {
    expect([on("george", 2026), on("mark", 2026)]).toEqual(["23/4", "25/4"]);
    expect([on("george", 2027), on("mark", 2027)]).toEqual(["3/5", "4/5"]);
    // Easter on 24 April: St Mark's usual day is Easter Monday, which is St George's.
    expect([on("george", 2022), on("mark", 2022)]).toEqual(["25/4", "26/4"]);
  });

  it("the others are always the same number of days from Easter", () => {
    expect((["theodore", "lazarus", "palm_sunday", "life_giving_spring", "thomas"] as const).map(feast => on(feast, 2026))).toEqual([
      "28/2",
      "4/4",
      "5/4",
      "17/4",
      "19/4",
    ]);
  });

  it("nextOccurrence works out next year's date once this year's is over", () => {
    expect(nextOccurrence({ feast: "george" }, { year: 2026, month: 4, day: 23 }).daysAway).toBe(0);
    expect(nextOccurrence({ feast: "george" }, { year: 2026, month: 4, day: 24 }).date).toEqual({ year: 2027, month: 5, day: 3 });
  });
});

describe("time zones", () => {
  it("accepts names a browser may send, and nothing else", () => {
    for (const name of ["Europe/Athens", "UTC", "Europe/Kyiv", "Asia/Kolkata"]) expect(isTimeZone(name), name).toBe(true);
    for (const name of ["", "Mars/Olympus", "<script>"]) expect(isTimeZone(name), name).toBe(false);
  });

  it("lists the saved one, even when the server uses another name for it", () => {
    const values = (saved: string) => timeZoneGroups(saved).flatMap(group => group.zones.map(zone => zone.value));
    for (const saved of ["Europe/Kyiv", "Europe/Kiev", "UTC", DEFAULT_TIME_ZONE]) {
      expect(values(saved).filter(value => value === saved)).toHaveLength(1);
    }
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
  const parse = (values: Record<string, string | undefined>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) if (value !== undefined) data.set(name, value);
    return specialDateInput.safeParse(readDateForm(data));
  };

  it("stores a moving name day as its feast, and ignores a day left over from another choice", () => {
    expect(parse({ kind: "moving", feast: "george", title: "left over", day: "23", month: "4" }).data).toEqual({
      kind: "name_day",
      title: null,
      feast: "george",
      day: null,
      month: null,
    });
  });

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
    { kind: "moving", feast: "", day: "1", month: "1" },
    { kind: "moving", feast: "christmas" },
  ])("rejects %o", values => {
    expect(parse(values).success).toBe(false);
  });
});
