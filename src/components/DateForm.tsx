"use client";

import { useId } from "react";
import type { FormState } from "@/lib/form-state";
import { CONTROL, DayMonthFields } from "./DayMonthFields";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  months: { value: string; label: string }[];
  kinds: { value: string; label: string }[];
  feasts: { value: string; label: string }[];
  defaultKind: string;
  titleMaxLength: number;
  text: Record<"kind" | "title" | "titleHint" | "feast" | "feastHint" | "when" | "day" | "month" | "choose" | "submit" | "pending", string>;
};

export function DateForm({ action, locale, months, kinds, feasts, defaultKind, titleMaxLength, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();

  const values = error?.values ?? {};
  const titleError = error?.fieldErrors?.title;
  const feastError = error?.fieldErrors?.feast;
  const whenError = error?.fieldErrors?.when;

  return (
    <form ref={formRef} action={formAction} className="group flex flex-col gap-5">
      <input type="hidden" name="locale" value={locale} />
      <div key={attempt} className="flex flex-col gap-5">
        <fieldset>
          <legend className="font-bold">{text.kind}</legend>
          <div className="mt-1.5 flex flex-col">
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

        {/* CSS shows the fields that belong to the chosen kind, so there is no state to keep in step. They can't be
            `required`: the browser would refuse to send the form because of a field nobody sees. The server checks them. */}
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

        <div className="hidden flex-col gap-1.5 group-has-[[value=moving]:checked]:flex">
          <label htmlFor={`${id}-feast`} className="font-bold">
            {text.feast}
          </label>
          <select
            id={`${id}-feast`}
            name="feast"
            defaultValue={values.feast ?? ""}
            aria-invalid={feastError ? true : undefined}
            aria-describedby={`${feastError ? `${id}-feast-error ` : ""}${id}-feast-hint`}
            className={`${CONTROL} w-full`}
          >
            <option value="">{text.choose}</option>
            {feasts.map(feast => (
              <option key={feast.value} value={feast.value}>
                {feast.label}
              </option>
            ))}
          </select>
          {feastError && (
            <p id={`${id}-feast-error`} className="text-sm font-bold text-danger">
              {feastError}
            </p>
          )}
          <p id={`${id}-feast-hint`} className="text-sm text-muted">
            {text.feastHint}
          </p>
        </div>

        <fieldset className="group-has-[[value=moving]:checked]:hidden">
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

      <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
    </form>
  );
}
