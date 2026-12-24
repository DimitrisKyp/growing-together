// The theme chosen on this device. Browser only.
import { isTheme, THEME_STORAGE_KEY } from "./theme";

export function saveThemeChoice(choice: string) {
  const root = document.documentElement;
  if (isTheme(choice)) root.dataset.theme = choice;
  else delete root.dataset.theme;

  try {
    // "system" is saved too: it is a choice, unlike a device where nobody chose anything.
    localStorage.setItem(THEME_STORAGE_KEY, isTheme(choice) ? choice : "system");
  } catch {
    // Storage is blocked: the theme still changes, it just isn't remembered.
  }
}

export function hasThemeChoice(): boolean {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) !== null;
  } catch {
    return true;
  }
}
