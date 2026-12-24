"use client";

import { useId, useState } from "react";
import type { FormState } from "@/lib/form-state";
import { CONTROL } from "./DayMonthFields";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Person = {
  id: string;
  name: string;
  isMe: boolean;
  // Their next date for an occasion, such as { birthday: "2027-03-01" }.
  nextDays: Record<string, string | undefined>;
};
type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  people: Person[];
  occasions: { value: string; label: string }[];
  visibilities: { value: string; label: string; hint: string }[];
  titleMaxLength: number;
  firstDay: string;
  text: Record<
    | "who"
    | "whoHint"
    | "occasion"
    | "choose"
    | "title"
    | "titleHint"
    | "day"
    | "dayFilledIn"
    | "visibility"
    | "visibilityHint"
    | "ownIsOpen"
    | "submit"
    | "pending",
    string
  >;
};

export function EventForm({ action, locale, people, occasions, visibilities, titleMaxLength, firstDay, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();
  const [celebrants, setCelebrants] = useState<string[]>([]);
  const [occasion, setOccasion] = useState("");
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] = useState("");
  // Null until somebody picks a day themselves. Until then it follows the person and the occasion.
  const [typedDay, setTypedDay] = useState<string | null>(null);

  const chosen = people.filter(person => celebrants.includes(person.id));
  const suggestedDay = chosen.map(person => person.nextDays[occasion]).find(day => day !== undefined);
  const day = typedDay ?? suggestedDay ?? "";
  // Nobody can keep a secret from themselves.
  const isForMe = chosen.some(person => person.isMe);
  const chosenVisibility = isForMe ? "open" : visibility;

  // Connects a field to its error and its hint.
  const describe = (field: string, hint?: boolean) => ({
    "aria-invalid": error?.fieldErrors?.[field] ? true : undefined,
    "aria-describedby":
      [error?.fieldErrors?.[field] && `${id}-${field}-error`, hint && `${id}-${field}-hint`].filter(Boolean).join(" ") || undefined,
  });
  const fieldError = (field: string) =>
    error?.fieldErrors?.[field] && (
      <p id={`${id}-${field}-error`} className="mt-1.5 text-sm font-bold text-danger">
        {error.fieldErrors[field]}
      </p>
    );

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <div key={attempt} className="flex flex-col gap-6">
        <fieldset>
          <legend className="font-bold">{text.who}</legend>
          <p id={`${id}-celebrants-hint`} className="text-sm text-muted">
            {text.whoHint}
          </p>
          <div className="mt-1.5 flex flex-col">
            {people.map(person => (
              <label key={person.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  name="celebrants"
                  value={person.id}
                  checked={celebrants.includes(person.id)}
                  onChange={event =>
                    setCelebrants(event.target.checked ? [...celebrants, person.id] : celebrants.filter(other => other !== person.id))
                  }
                  {...describe("celebrants", true)}
                  className="size-5 shrink-0 accent-accent"
                />
                <span className="min-w-0 wrap-anywhere">{person.name}</span>
              </label>
            ))}
          </div>
          {fieldError("celebrants")}
        </fieldset>

        <div>
          <label htmlFor={`${id}-occasion`} className="font-bold">
            {text.occasion}
          </label>
          <select
            id={`${id}-occasion`}
            name="occasion"
            required
            // Not `value`: React empties the form after an action, and a select would then jump to its first option.
            defaultValue={occasion}
            onChange={event => setOccasion(event.target.value)}
            {...describe("occasion")}
            className={`${CONTROL} mt-1.5 w-full`}
          >
            <option value="">{text.choose}</option>
            {occasions.map(option => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          {fieldError("occasion")}
        </div>

        <div>
          <label htmlFor={`${id}-title`} className="font-bold">
            {text.title}
          </label>
          <input
            id={`${id}-title`}
            name="title"
            required
            autoComplete="off"
            maxLength={titleMaxLength}
            value={title}
            onChange={event => setTitle(event.target.value)}
            {...describe("title", true)}
            className={`${CONTROL} mt-1.5 w-full`}
          />
          {fieldError("title")}
          <p id={`${id}-title-hint`} className="mt-1.5 text-sm text-muted">
            {text.titleHint}
          </p>
        </div>

        <div>
          <label htmlFor={`${id}-day`} className="font-bold">
            {text.day}
          </label>
          <input
            id={`${id}-day`}
            name="day"
            type="date"
            required
            min={firstDay}
            value={day}
            onChange={event => setTypedDay(event.target.value)}
            {...describe("day", true)}
            className={`${CONTROL} mt-1.5 w-full`}
          />
          {fieldError("day")}
          {/* Announced, because the day changes while somebody is in another field. */}
          <p id={`${id}-day-hint`} role="status" className="mt-1.5 text-sm text-muted empty:hidden">
            {typedDay === null && suggestedDay ? text.dayFilledIn : ""}
          </p>
        </div>

        <fieldset>
          <legend className="font-bold">{text.visibility}</legend>
          <p id={`${id}-visibility-hint`} className="text-sm text-muted">
            {isForMe ? text.ownIsOpen : text.visibilityHint}
          </p>
          <div className="mt-1.5 flex flex-col gap-2">
            {visibilities.map(option => (
              <label
                key={option.value}
                className="flex min-h-11 items-start gap-3 rounded-lg border border-border bg-surface p-3 has-checked:border-accent has-disabled:opacity-60"
              >
                <input
                  type="radio"
                  name="visibility"
                  value={option.value}
                  required
                  disabled={isForMe && option.value === "secret"}
                  checked={chosenVisibility === option.value}
                  onChange={() => setVisibility(option.value)}
                  {...describe("visibility", true)}
                  className="mt-0.5 size-5 shrink-0 accent-accent"
                />
                <span>
                  <span className="font-bold">{option.label}</span>
                  <span className="block text-sm text-muted">{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
          {fieldError("visibility")}
        </fieldset>
      </div>
      <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
    </form>
  );
}
