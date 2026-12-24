"use client";

import { useOptimistic } from "react";

type Props = {
  action: (data: FormData) => Promise<void>;
  hidden: Record<string, string>;
  current: string | null;
  choices: { value: string; label: string }[];
  label: string;
};

export function RsvpButtons({ action, hidden, current, choices, label }: Props) {
  // Shows the new answer at once. When the action is done, React drops this and shows what the server says.
  const [shown, showAtOnce] = useOptimistic(current);
  return (
    <form
      action={async data => {
        showAtOnce(String(data.get("rsvp")));
        await action(data);
      }}
      role="group"
      aria-label={label}
      className="flex flex-wrap gap-2"
    >
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {choices.map(choice => (
        <button
          key={choice.value}
          type="submit"
          name="rsvp"
          value={choice.value}
          aria-pressed={shown === choice.value}
          className="min-h-11 rounded-lg border border-control px-4 text-sm font-bold aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent"
        >
          {choice.label}
        </button>
      ))}
    </form>
  );
}
