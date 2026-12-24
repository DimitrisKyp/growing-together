import type { MetadataRoute } from "next";
import en from "../../messages/en.json";

// Makes the app installable. There is one manifest for all languages, and only the name is shown to people.
export default function manifest(): MetadataRoute.Manifest {
  return {
    // Tells browsers it is the same app, even if start_url changes one day.
    id: "/",
    name: en.App.name,
    short_name: "Growing",
    description: en.App.description,
    // src/proxy.ts sends it on to the person's language.
    start_url: "/",
    display: "standalone",
    // Shown while the app opens. The colours of the "daylight" theme.
    background_color: "#fff8ef",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      // Android cuts this one into its own shape, so the drawing keeps away from the edges.
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
