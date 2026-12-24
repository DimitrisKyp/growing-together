import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import manifest from "@/app/manifest";

it("the manifest has what browsers need to install the app, and its icons exist in the right size", () => {
  const { icons = [], ...rest } = manifest();
  expect(rest).toMatchObject({ start_url: "/", display: "standalone", name: "Growing Together" });
  expect(icons.map(icon => icon.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const { src, sizes } of icons) {
    expect(existsSync(`public${src}`), src).toBe(true);
    // A PNG file keeps its width and height in bytes 16 to 23.
    const file = readFileSync(`public${src}`);
    expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`, src).toBe(sizes);
  }
});
