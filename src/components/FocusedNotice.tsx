"use client";

import { useEffect, useRef, type ReactNode } from "react";

// Tells people what their button did. Taking the focus makes screen readers read it, and keyboard users continue from
// here instead of from the top of the page.
export function FocusedNotice({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <p ref={ref} tabIndex={-1} className="rounded-2xl border border-border bg-surface p-4 font-bold outline-none">
      {children}
    </p>
  );
}
