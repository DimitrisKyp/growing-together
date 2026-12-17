"use client";

// Runs while the browser reads the HTML. React warns about scripts rendered in the browser, so there it
// becomes inert text. See node_modules/next/dist/docs/app/guides/preventing-flash-before-hydration.md
export function InlineScript({ html }: { html: string }) {
  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
