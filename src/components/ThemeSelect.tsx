"use client";

import { useSyncExternalStore } from "react";
import { isTheme, type ThemeChoice } from "@/lib/theme";
import { saveThemeChoice } from "@/lib/theme-choice";

// The <html data-theme> attribute is the single source of truth; React only subscribes to it.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function readChoice(): ThemeChoice {
  const theme = document.documentElement.dataset.theme;
  return isTheme(theme) ? theme : "system";
}

type Props = { label: string; options: { value: ThemeChoice; label: string }[] };

export function ThemeSelect({ label, options }: Props) {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as const);

  return (
    <select
      aria-label={label}
      value={choice}
      onChange={event => saveThemeChoice(event.target.value)}
      className="min-h-11 rounded-lg border border-control bg-surface px-3 text-sm text-foreground"
    >
      {options.map(option => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
