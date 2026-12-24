"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { IDLE, type FormState } from "@/lib/form-state";
import { saveThemeChoice } from "@/lib/theme-choice";
import { CONTROL, DayMonthFields } from "./DayMonthFields";

type Option = { value: string; label: string; hint?: string };

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  // The names match the form's fields.
  values: Record<string, string>;
  text: Record<"name" | "birthday" | "birthdayHint" | "day" | "month" | "year" | "choose" | "roastLevel" | "submit" | "pending", string>;
  nameMaxLength: number;
  months: Option[];
  roastLevels: Option[];
  // Only on the profile page: onboarding asks for as little as possible.
  settings?: {
    showBirthYear: string;
    hide: string;
    hideHint: string;
    language: string;
    languages: Option[];
    timeZone: string;
    timeZoneHint: string;
    timeZones: { region: string; zones: Option[] }[];
    theme: string;
    themeHint: string;
    themes: Option[];
  };
};

export function ProfileForm({ action, locale, values: saved, text, nameMaxLength, months, roastLevels, settings }: Props) {
  // `attempt` counts answers from the server; see the key below.
  const [{ state, attempt }, formAction, pending] = useActionState(
    async (previous: { state: FormState; attempt: number }, data: FormData) => {
      // Onboarding doesn't ask for the time zone: this device knows it.
      if (!settings) data.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);
      const next = await action(previous.state, data);
      if (next.status === "done") saveThemeChoice(String(data.get("theme")));
      return { state: next, attempt: previous.attempt + 1 };
    },
    { state: IDLE, attempt: 0 },
  );
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();

  // After a failed attempt, move to the first problem, so keyboard and screen reader users don't have to look for it.
  useEffect(() => {
    if (state.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-message]')?.focus();
  }, [state]);

  const error = state.status === "error" ? state : undefined;
  const values = error?.values ?? saved;
  const nameError = error?.fieldErrors?.name;
  const birthdayError = error?.fieldErrors?.birthday;
  const birthdayProps = {
    "aria-invalid": birthdayError ? true : undefined,
    "aria-describedby": birthdayError ? `${id}-birthday-error` : undefined,
    className: `${CONTROL} w-full`,
  } as const;

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />

      {/* React resets a form after its action, and a <select> then forgets a changed defaultValue. A new key builds
          the fields again with the right values. */}
      <div key={attempt} className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="font-bold">
            {text.name}
          </label>
          <input
            id={`${id}-name`}
            name="name"
            autoComplete="name"
            required
            maxLength={nameMaxLength}
            defaultValue={values.name}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
            className={CONTROL}
          />
          {nameError && (
            <p id={`${id}-name-error`} className="text-sm font-bold text-danger">
              {nameError}
            </p>
          )}
        </div>

        <fieldset aria-describedby={`${id}-birthday-hint`}>
          <legend className="font-bold">{text.birthday}</legend>
          <div className="mt-1.5 grid grid-cols-[1fr_2fr_1fr] gap-3">
            <DayMonthFields
              names={{ day: "birthDay", month: "birthMonth" }}
              text={text}
              months={months}
              values={{ day: values.birthDay, month: values.birthMonth }}
              errorId={birthdayError ? `${id}-birthday-error` : undefined}
              birthday
            />
            <label className="flex flex-col gap-1 text-sm">
              {text.year}
              <input
                name="birthYear"
                autoComplete="bday-year"
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                defaultValue={values.birthYear}
                {...birthdayProps}
              />
            </label>
          </div>
          {birthdayError && (
            <p id={`${id}-birthday-error`} className="mt-1.5 text-sm font-bold text-danger">
              {birthdayError}
            </p>
          )}
          <p id={`${id}-birthday-hint`} className="mt-1.5 text-sm text-muted">
            {text.birthdayHint}
          </p>
          {settings && (
            <label className="mt-1 flex min-h-11 items-center gap-3">
              <input type="checkbox" name="showBirthYear" defaultChecked={values.showBirthYear === "on"} className="size-5 accent-accent" />
              {settings.showBirthYear}
            </label>
          )}
        </fieldset>

        <fieldset>
          <legend className="font-bold">{text.roastLevel}</legend>
          <div className="mt-1.5 flex flex-col gap-2">
            {roastLevels.map(level => (
              <label
                key={level.value}
                className="flex min-h-11 items-start gap-3 rounded-lg border border-border bg-surface p-3 has-checked:border-accent"
              >
                <input
                  type="radio"
                  name="roastLevel"
                  value={level.value}
                  required
                  defaultChecked={values.roastLevel === level.value}
                  className="mt-0.5 size-5 shrink-0 accent-accent"
                />
                <span>
                  <span className="font-bold">{level.label}</span>
                  <span className="block text-sm text-muted">{level.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {settings && (
          <>
            <div>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  name="hiddenFromFriendLists"
                  defaultChecked={values.hiddenFromFriendLists === "on"}
                  aria-describedby={`${id}-hide-hint`}
                  className="size-5 shrink-0 accent-accent"
                />
                <span className="font-bold">{settings.hide}</span>
              </label>
              <p id={`${id}-hide-hint`} className="text-sm text-muted">
                {settings.hideHint}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-language`} className="font-bold">
                {settings.language}
              </label>
              <select id={`${id}-language`} name="language" defaultValue={values.language} className={CONTROL}>
                {settings.languages.map(option => (
                  <option key={option.value} value={option.value} lang={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-time-zone`} className="font-bold">
                {settings.timeZone}
              </label>
              <select
                id={`${id}-time-zone`}
                name="timeZone"
                defaultValue={values.timeZone}
                aria-describedby={`${id}-time-zone-hint`}
                className={CONTROL}
              >
                {settings.timeZones.map(group => (
                  <optgroup key={group.region} label={group.region}>
                    {group.zones.map(zone => (
                      <option key={zone.value} value={zone.value}>
                        {zone.label}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <p id={`${id}-time-zone-hint`} className="text-sm text-muted">
                {settings.timeZoneHint}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-theme`} className="font-bold">
                {settings.theme}
              </label>
              <select id={`${id}-theme`} name="theme" defaultValue={values.theme} aria-describedby={`${id}-theme-hint`} className={CONTROL}>
                {settings.themes.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p id={`${id}-theme-hint`} className="text-sm text-muted">
                {settings.themeHint}
              </p>
            </div>
          </>
        )}
      </div>

      {error?.message && (
        <p role="alert" data-form-message tabIndex={-1} className="font-bold text-danger outline-none">
          {error.message}
        </p>
      )}
      {/* Always in the page, because screen readers announce changes inside a status, not one that appears. */}
      <p role="status" className="font-bold empty:hidden">
        {state.status === "done" && !pending ? state.message : ""}
      </p>

      <button type="submit" disabled={pending} className="min-h-11 rounded-lg bg-accent px-5 font-bold text-on-accent disabled:opacity-70">
        {pending ? text.pending : text.submit}
      </button>
    </form>
  );
}
