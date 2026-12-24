"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

type Props = {
  action: (data: FormData) => Promise<void>;
  hidden: Record<string, string>;
  // For screen readers, when several buttons on a page have the same text.
  label?: string;
  danger?: boolean;
  children: ReactNode;
};

// One button that does one thing. It works before JavaScript has loaded.
export function ActionButton({ action, hidden, ...button }: Props) {
  return (
    <form action={action}>
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Submit {...button} />
    </form>
  );
}

function Submit({ label, danger, children }: Pick<Props, "label" | "danger" | "children">) {
  // Prevents a second click while the first is on its way.
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-label={label}
      className={`min-h-11 rounded-lg border px-4 text-sm font-bold disabled:opacity-70 ${danger ? "border-danger text-danger" : "border-control"}`}
    >
      {children}
    </button>
  );
}
