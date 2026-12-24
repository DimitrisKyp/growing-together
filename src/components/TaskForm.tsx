"use client";

import { useId } from "react";
import type { FormState } from "@/lib/form-state";
import { CONTROL } from "./DayMonthFields";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  titleMaxLength: number;
  // Without `hide` there is nobody to hide it from, or the person is a celebrant themselves.
  text: Record<"title" | "submit" | "pending", string> & { hide?: string };
};

export function TaskForm({ action, hidden, titleMaxLength, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();
  const titleError = error?.fieldErrors?.title;
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-3">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <div key={attempt} className="flex flex-col gap-2">
        <label htmlFor={`${id}-title`} className="font-bold">
          {text.title}
        </label>
        <input
          id={`${id}-title`}
          name="title"
          // After each answer, so several tasks can be typed one after the other.
          autoFocus={attempt > 0}
          required
          autoComplete="off"
          maxLength={titleMaxLength}
          defaultValue={error?.values?.title}
          aria-invalid={titleError ? true : undefined}
          aria-describedby={titleError ? `${id}-title-error` : undefined}
          className={CONTROL}
        />
        {titleError && (
          <p id={`${id}-title-error`} className="text-sm font-bold text-danger">
            {titleError}
          </p>
        )}
        {text.hide && (
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              name="hide"
              defaultChecked={error?.values ? error.values.hide === "on" : true}
              className="size-5 shrink-0 accent-accent"
            />
            <span className="min-w-0 wrap-anywhere">{text.hide}</span>
          </label>
        )}
      </div>
      <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
    </form>
  );
}
