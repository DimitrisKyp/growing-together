"use client";

import { useEffect } from "react";

// Asks Better Auth's route to extend the session and its cookie, which a page can't do while it renders.
// AccountMenu shows it only when the session is due, about once a day.
export function KeepSignedIn() {
  useEffect(() => {
    // If it fails, the person is still signed in and the next page tries again.
    fetch("/api/auth/get-session").catch(() => {});
  }, []);
  return null;
}
