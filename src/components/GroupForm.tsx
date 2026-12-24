"use client";

import { useId } from "react";
import type { FormState } from "@/lib/form-state";
import { CONTROL } from "./DayMonthFields";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  id: string;
  name: string;
  nameMaxLength: number;
  people: { id: string; name: string; isMember: boolean }[];
  text: Record<"name" | "members" | "noFriends" | "submit" | "pending", string>;
};

export function GroupForm({ action, locale, id: groupId, name, nameMaxLength, people, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();
  const nameError = error?.fieldErrors?.name;
  const ticked = error?.values?.members?.split(",");

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="id" value={groupId} />
      <div key={attempt} className="flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className="font-bold">
            {text.name}
          </label>
          <input
            id={`${id}-name`}
            name="name"
            autoComplete="off"
            required
            maxLength={nameMaxLength}
            defaultValue={error?.values?.name ?? name}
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
        <fieldset>
          <legend className="font-bold">{text.members}</legend>
          {people.length === 0 && <p className="mt-1.5 text-muted">{text.noFriends}</p>}
          <div className="mt-1.5 flex flex-col">
            {people.map(person => (
              <label key={person.id} className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  name="members"
                  value={person.id}
                  defaultChecked={ticked ? ticked.includes(person.id) : person.isMember}
                  className="size-5 shrink-0 accent-accent"
                />
                <span className="min-w-0 wrap-anywhere">{person.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
    </form>
  );
}
