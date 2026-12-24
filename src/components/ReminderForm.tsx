"use client";

import { useId } from "react";
import type { FormState } from "@/lib/form-state";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Option = { value: string; label: string; hint?: string };
type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  // Lists are joined with commas, as in the answer after an error.
  values: Record<"daysBefore" | "channel" | "paused" | "mutedFriends", string>;
  days: Option[];
  channels: Option[];
  friends: Option[];
  text: Record<"days" | "channel" | "paused" | "pausedHint" | "muted" | "mutedHint" | "submit" | "pending", string>;
};

const ROW = "flex min-h-11 items-center gap-3";

export function ReminderForm({ action, locale, values: saved, days, channels, friends, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();
  const values = { ...saved, ...error?.values };
  const daysError = error?.fieldErrors?.daysBefore;
  const isIn = (list: string, value: string) => list.split(",").includes(value);

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <div key={attempt} className="flex flex-col gap-6">
        <fieldset>
          <legend className="font-bold">{text.days}</legend>
          <div className="mt-1.5 flex flex-col">
            {days.map(day => (
              <label key={day.value} className={ROW}>
                <input
                  type="checkbox"
                  name="daysBefore"
                  value={day.value}
                  defaultChecked={isIn(values.daysBefore, day.value)}
                  aria-invalid={daysError ? true : undefined}
                  aria-describedby={daysError ? `${id}-days-error` : undefined}
                  className="size-5 shrink-0 accent-accent"
                />
                {day.label}
              </label>
            ))}
          </div>
          {daysError && (
            <p id={`${id}-days-error`} className="mt-1.5 text-sm font-bold text-danger">
              {daysError}
            </p>
          )}
        </fieldset>

        <fieldset>
          <legend className="font-bold">{text.channel}</legend>
          <div className="mt-1.5 flex flex-col">
            {channels.map(channel => (
              <label key={channel.value} className={ROW}>
                <input
                  type="radio"
                  name="channel"
                  value={channel.value}
                  required
                  defaultChecked={values.channel === channel.value}
                  className="size-5 shrink-0 accent-accent"
                />
                <span>
                  {channel.label}
                  {channel.hint && <span className="block text-sm text-muted">{channel.hint}</span>}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {friends.length > 0 && (
          <fieldset aria-describedby={`${id}-muted-hint`}>
            <legend className="font-bold">{text.muted}</legend>
            <p id={`${id}-muted-hint`} className="text-sm text-muted">
              {text.mutedHint}
            </p>
            <div className="mt-1.5 flex flex-col">
              {friends.map(friend => (
                <label key={friend.value} className={ROW}>
                  <input
                    type="checkbox"
                    name="mutedFriends"
                    value={friend.value}
                    defaultChecked={isIn(values.mutedFriends, friend.value)}
                    className="size-5 shrink-0 accent-accent"
                  />
                  <span className="min-w-0 wrap-anywhere">{friend.label}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div>
          <label className={ROW}>
            <input
              type="checkbox"
              name="paused"
              defaultChecked={values.paused === "on"}
              aria-describedby={`${id}-paused-hint`}
              className="size-5 shrink-0 accent-accent"
            />
            <span className="font-bold">{text.paused}</span>
          </label>
          <p id={`${id}-paused-hint`} className="text-sm text-muted">
            {text.pausedHint}
          </p>
        </div>
      </div>
      <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
    </form>
  );
}
