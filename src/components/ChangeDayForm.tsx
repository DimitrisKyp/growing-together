"use client";

import { useId } from "react";
import type { FormState } from "@/lib/form-state";
import { CONTROL } from "./DayMonthFields";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  day: string;
  firstDay: string;
  text: Record<"day" | "hint" | "submit" | "pending", string>;
};

export function ChangeDayForm({ action, hidden, day, firstDay, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();
  const dayError = error?.fieldErrors?.day;
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div key={attempt}>
        <label htmlFor={`${id}-day`} className="font-bold">
          {text.day}
        </label>
        <input
          id={`${id}-day`}
          name="day"
          type="date"
          required
          min={firstDay}
          defaultValue={error?.values?.day ?? day}
          aria-invalid={dayError ? true : undefined}
          aria-describedby={`${dayError ? `${id}-error ` : ""}${id}-hint`}
          className={`${CONTROL} mt-1.5 w-full`}
        />
        {dayError && (
          <p id={`${id}-error`} className="mt-1.5 text-sm font-bold text-danger">
            {dayError}
          </p>
        )}
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">
          {text.hint}
        </p>
      </div>
      <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
    </form>
  );
}
