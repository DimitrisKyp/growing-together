// Time zones by name ("Europe/Athens"), not as "+2": the name also knows when the clocks change.
export const DEFAULT_TIME_ZONE = "Europe/Athens";

export function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

// For a list, by region. Browsers don't all use the same names (Europe/Kiev, Europe/Kyiv), so the saved one is added if
// it is missing. Otherwise the list would show another one, and saving the form would change it.
export function timeZoneGroups(saved: string) {
  const names = [...new Set([...Intl.supportedValuesOf("timeZone"), DEFAULT_TIME_ZONE, "UTC", saved])].sort();
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const value of names) {
    const slash = value.indexOf("/");
    const region = slash < 0 ? "UTC" : value.slice(0, slash);
    const label = value.slice(slash + 1).replaceAll("_", " ");
    groups.set(region, [...(groups.get(region) ?? []), { value, label }]);
  }
  return [...groups].map(([region, zones]) => ({ region, zones }));
}
