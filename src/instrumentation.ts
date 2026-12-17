// Runs once when the server starts. A missing setting stops it here, not later in front of a user.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./lib/env");
}
