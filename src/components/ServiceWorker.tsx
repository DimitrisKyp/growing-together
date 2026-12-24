"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/service-worker";

// Without a service worker, or in a browser that can't have one, the app works the same while online.
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    registerServiceWorker().catch(() => {
      // Some private windows refuse it.
    });
  }, []);
  return null;
}
