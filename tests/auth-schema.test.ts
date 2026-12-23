import { getAuthTables } from "better-auth/db";
import { getTableColumns, type Table } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import * as schema from "@/db/schema";

// The table options from src/lib/auth.ts (it can't be imported here: it needs a server and its settings).
// Adding a Better Auth plugin can add tables or fields: list it here too, then run db:generate.
const tables = getAuthTables({ emailAndPassword: { enabled: true } });
const ourTables = schema as unknown as Record<string, Table>;

// Better Auth looks tables up by their name plus "s" (usePlural in src/lib/auth.ts).
describe.each(Object.values(tables).map(table => [table.modelName, table] as const))("table %s", (modelName, table) => {
  const columns = getTableColumns(ourTables[`${modelName}s`] ?? ({} as Table));

  it("exists in src/db/schema", () => {
    expect(ourTables).toHaveProperty(`${modelName}s`);
  });

  it.each(Object.entries(table.fields))("has %s, required exactly when Better Auth requires it", (field, definition) => {
    expect(columns, `${modelName}s.${field} is missing`).toHaveProperty(field);
    expect(columns[field].notNull).toBe(definition.required !== false);
  });

  it("uses uuid ids, as set in src/lib/auth.ts (generateId: uuid)", () => {
    expect(columns.id.getSQLType()).toBe("uuid");
  });
});
