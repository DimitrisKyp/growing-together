"use client";

import { useSyncExternalStore } from "react";
import { isTheme, THEME_STORAGE_KEY, type Theme } from "@/lib/theme";

type Choice = Theme | "system";

// The <html data-theme> attribute is the single source of truth; React only subscribes to it.
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function readChoice(): Choice {
  const theme = document.documentElement.dataset.theme;
  return isTheme(theme) ? theme : "system";
}

function saveChoice(choice: string) {
  const root = document.documentElement;
  if (isTheme(choice)) root.dataset.theme = choice;
  else delete root.dataset.theme;

  try {
    if (isTheme(choice)) localStorage.setItem(THEME_STORAGE_KEY, choice);
    else localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Storage is blocked: the theme still changes, it just isn't remembered.
  }
}

type Props = { label: string; options: { value: Choice; label: string }[] };

export function ThemeSelect({ label, options }: Props) {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as const);

  return (
    <select
      aria-label={label}
      value={choice}
      onChange={event => saveChoice(event.target.value)}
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
