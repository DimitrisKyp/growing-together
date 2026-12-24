import type { Day } from "./calendar";

// UTC on both sides: a day must not move to the one before in another timezone. Without a year, 2000 is used, because
// it has a 29 February.
export function formatDay(locale: string, { year, month, day }: Omit<Day, "year"> & { year?: number | null }, showYear = false): string {
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: showYear ? "numeric" : undefined, timeZone: "UTC" }).format(
    Date.UTC(year ?? 2000, month - 1, day),
  );
}

export function monthOptions(locale: string) {
  const name = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1), label: name.format(Date.UTC(2000, i, 1)) }));
}
