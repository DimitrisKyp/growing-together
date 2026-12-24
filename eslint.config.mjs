import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const LINK = { name: "next/link", message: "Use Link from @/i18n/navigation, so links keep the language." };
const NO_DATABASE = {
  group: ["@/db", "@/db/*", "**/db", "**/db/*"],
  message: "Pages, components and actions ask a function in src/lib, which checks who may see what.",
};
const NO_EVENT_TABLES = {
  group: ["@/db/schema", "@/db/schema/events"],
  importNames: ["events", "eventPeople", "eventInvitations", "eventTasks", "eventNotices", "eventHistory", "eventHistoryPeople"],
  message: "Use the functions in src/lib/events.ts and its neighbours, which ask can() every time.",
};
// The data access layer: the only files that talk to the database.
const DATA_FILES = [
  "friends",
  "groups",
  "invitations",
  "limits",
  "profile",
  "push",
  "reminder-preferences",
  "reminders",
  "special-dates",
].map(name => `src/lib/${name}.ts`);

const EVENT_FILES = ["events", "event-changes", "event-history", "event-invitations", "event-job", "event-notices", "event-tasks"].map(
  name => `src/lib/${name}.ts`,
);

const restrictImports = (...patterns) => ({ "no-restricted-imports": ["error", { paths: [LINK], patterns }] });

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  // Later blocks replace the rule of earlier ones, so the files with more rights come last.
  { files: ["src/**/*.{ts,tsx}"], ignores: ["src/i18n/**", "src/db/**"], rules: restrictImports(NO_DATABASE) },
  { files: DATA_FILES, rules: restrictImports(NO_EVENT_TABLES) },
  {
    files: [...EVENT_FILES, "src/lib/auth.ts", "src/lib/rate-limit.ts"],
    rules: restrictImports(),
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
