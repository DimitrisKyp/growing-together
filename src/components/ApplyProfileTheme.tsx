"use client";

import { useEffect } from "react";
import type { ThemeChoice } from "@/lib/theme";
import { hasThemeChoice, saveThemeChoice } from "@/lib/theme-choice";

// Brings the profile's theme to a device where none was chosen yet.
export function ApplyProfileTheme({ theme }: { theme: ThemeChoice }) {
  useEffect(() => {
    if (theme !== "system" && !hasThemeChoice()) saveThemeChoice(theme);
  }, [theme]);
  return null;
}
