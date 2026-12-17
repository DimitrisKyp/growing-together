// To add a theme: add its name here, its colours in globals.css and its label in messages/*.json.
export const THEMES = ["daylight", "midnight"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_STORAGE_KEY = "theme";

export function isTheme(value: unknown): value is Theme {
  return THEMES.some(theme => theme === value);
}

// Runs in <head> before the first paint, so the saved theme never flashes. With nothing saved,
// there is no attribute and the CSS follows the device setting. Storage can be blocked: ignore that.
export const THEME_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(${JSON.stringify(THEMES)}.includes(t))document.documentElement.dataset.theme=t}catch{}`;
