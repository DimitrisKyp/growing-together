// Starts Vitest. On Windows, VS Code may open a terminal in "c:\..." while Node finds files in "C:\...".
// Vitest then loads itself twice and every test crashes, so the drive letter is made upper case first.
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd().replace(/^[a-z]:/, drive => drive.toUpperCase());
process.chdir(root);
const cli = join(root, "node_modules/vitest/vitest.mjs");
process.argv[1] = cli;
await import(pathToFileURL(cli).href);
