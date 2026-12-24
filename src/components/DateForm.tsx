"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { IDLE, type FormState } from "@/lib/form-state";
import { CONTROL, DayMonthFields } from "./DayMonthFields";

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  months: { value: string; label: string }[];
  kinds: { value: string; label: string }[];
  defaultKind: string;
  titleMaxLength: number;
  text: Record<"kind" | "title" | "titleHint" | "when" | "day" | "month" | "choose" | "submit" | "pending", string>;
};

export function DateForm({ action, locale, months, kinds, defaultKind, titleMaxLength, text }: Props) {
  // `attempt` is the fields' key: see ProfileForm.
  const [{ state, attempt }, formAction, pending] = useActionState(
    async (previous: { state: FormState; attempt: number }, data: FormData) => ({
      state: await action(previous.state, data),
      attempt: previous.attempt + 1,
    }),
    { state: IDLE, attempt: 0 },
  );
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();

  useEffect(() => {
    if (state.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-message]')?.focus();
  }, [state]);

  const error = state.status === "error" ? state : undefined;
  const values = error?.values ?? {};
  const titleError = error?.fieldErrors?.title;
  const whenError = error?.fieldErrors?.when;

  return (
    <form ref={formRef} action={formAction} className="group flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <div key={attempt} className="flex flex-col gap-5">
        <fieldset>
          <legend className="font-bold">{text.kind}</legend>
          <div className="mt-1.5 flex flex-wrap gap-x-6">
            {kinds.map(kind => (
              <label key={kind.value} className="flex min-h-11 items-center gap-3">
                <input
                  type="radio"
                  name="kind"
                  value={kind.value}
                  required
                  defaultChecked={(values.kind ?? defaultKind) === kind.value}
                  className="size-5 accent-accent"
                />
                {kind.label}
              </label>
            ))}
          </div>
        </fieldset>

        {/* CSS shows it when "custom" is chosen, so it also works before JavaScript has loaded. It can't be `required`:
            the browser would refuse to send the form because of a field nobody sees. The server checks it. */}
        <div className="hidden flex-col gap-1.5 group-has-[[value=custom]:checked]:flex">
          <label htmlFor={`${id}-title`} className="font-bold">
            {text.title}
          </label>
          <input
            id={`${id}-title`}
            name="title"
            autoComplete="off"
            maxLength={titleMaxLength}
            defaultValue={values.title}
            aria-invalid={titleError ? true : undefined}
            aria-describedby={`${titleError ? `${id}-title-error ` : ""}${id}-title-hint`}
            className={CONTROL}
          />
          {titleError && (
            <p id={`${id}-title-error`} className="text-sm font-bold text-danger">
              {titleError}
            </p>
          )}
          <p id={`${id}-title-hint`} className="text-sm text-muted">
            {text.titleHint}
          </p>
        </div>

        <fieldset>
          <legend className="font-bold">{text.when}</legend>
          <div className="mt-1.5 grid grid-cols-[1fr_2fr] gap-3">
            <DayMonthFields
              names={{ day: "day", month: "month" }}
              text={text}
              months={months}
              values={values}
              errorId={whenError ? `${id}-when-error` : undefined}
            />
          </div>
          {whenError && (
            <p id={`${id}-when-error`} className="mt-1.5 text-sm font-bold text-danger">
              {whenError}
            </p>
          )}
        </fieldset>
      </div>

      {error?.message && (
        <p role="alert" data-form-message tabIndex={-1} className="font-bold text-danger outline-none">
          {error.message}
        </p>
      )}
      <p role="status" className="font-bold empty:hidden">
        {state.status === "done" && !pending ? state.message : ""}
      </p>
      <button type="submit" disabled={pending} className="min-h-11 rounded-lg bg-accent px-5 font-bold text-on-accent disabled:opacity-70">
        {pending ? text.pending : text.submit}
      </button>
    </form>
  );
}
