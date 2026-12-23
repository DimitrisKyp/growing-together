import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { THEMES } from "@/lib/theme";

const css = readFileSync("src/app/globals.css", "utf8");

function colours(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`No "${selector}" in globals.css`);
  const block = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map(match => [match[1], match[2]]));
}

// WCAG 2 contrast: https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
}

describe.each(THEMES)("theme %s", theme => {
  const c = colours(`[data-theme="${theme}"]`);

  it.each([
    ["foreground", "background"],
    ["foreground", "surface"],
    ["muted", "background"],
    ["muted", "surface"],
    ["accent", "background"],
    ["accent", "surface"],
    ["on-accent", "accent"],
    ["danger", "background"],
    ["danger", "surface"],
  ])("%s on %s is readable (4.5:1)", (text, background) => {
    expect(contrast(c[text], c[background])).toBeGreaterThanOrEqual(4.5);
  });

  it("shows where controls are (3:1)", () => {
    expect(contrast(c.control, c.surface)).toBeGreaterThanOrEqual(3);
  });
});

it("uses the midnight colours for devices in dark mode", () => {
  expect(colours(":root:not([data-theme])")).toEqual(colours('[data-theme="midnight"]'));
});
