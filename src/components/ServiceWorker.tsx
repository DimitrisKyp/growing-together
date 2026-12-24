"use client";

import { useEffect } from "react";

// Installs public/sw.js. Without it, or in a browser that can't, the app works the same while online.
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // Some private windows refuse it.
    });
  }, []);
  return null;
}
