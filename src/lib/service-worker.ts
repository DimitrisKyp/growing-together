// Installs public/sw.js, or finds the one that is already there. Browser only.
export function registerServiceWorker() {
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
}
