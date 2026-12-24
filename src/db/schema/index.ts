// Every table is exported from here; drizzle-kit reads this file to write migrations.
// Enable RLS on every table with .enableRLS(): with no policies, Supabase's public Data API can't read it.
export * from "./auth";
export * from "./rate-limits";
export * from "./profiles";
export * from "./friends";
export * from "./special-dates";
export * from "./groups";
export * from "./push-subscriptions";
export * from "./reminders";
export * from "./events";
