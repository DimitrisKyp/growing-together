"use client";

import { useOptimistic } from "react";

type Props = {
  action: (data: FormData) => Promise<void>;
  hidden: Record<string, string>;
  title: string;
  done: boolean;
  disabled: boolean;
};

export function TaskCheckbox({ action, hidden, title, done, disabled }: Props) {
  // Ticked at once, before the server has answered. If saving fails, it goes back by itself.
  const [shown, showAtOnce] = useOptimistic(done);
  return (
    <form
      action={async data => {
        showAtOnce(data.get("done") === "true");
        await action(data);
      }}
      className="min-w-0 grow"
    >
      {Object.entries({ ...hidden, done: String(!shown) }).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button
        type="submit"
        role="checkbox"
        aria-checked={shown}
        disabled={disabled}
        className="group flex min-h-11 w-full items-center gap-3 text-left"
      >
        <span
          aria-hidden
          className="flex size-5 shrink-0 items-center justify-center rounded border border-control text-sm font-bold text-transparent group-aria-checked:border-accent group-aria-checked:bg-accent group-aria-checked:text-on-accent"
        >
          ✓
        </span>
        <span className="min-w-0 wrap-anywhere group-aria-checked:text-muted group-aria-checked:line-through">{title}</span>
      </button>
    </form>
  );
}
