"use client";

import { useId, useState } from "react";
import type { FormState } from "@/lib/form-state";
import { FormFooter } from "./FormFooter";
import { useServerForm } from "./useServerForm";

type Person = { id: string; name: string; hint?: string };
type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  locale: string;
  eventId: string;
  groups: { name: string; memberIds: string[] }[];
  friends: Person[];
  friendsOfFriends: Person[];
  text: Record<"groups" | "friends" | "friendsOfFriends" | "friendsOfFriendsHint" | "submit" | "pending", string>;
};

export function InviteToEventForm({ action, locale, eventId, groups, friends, friendsOfFriends, text }: Props) {
  const { formRef, formAction, pending, attempt, error, doneMessage } = useServerForm(action);
  const id = useId();
  const [chosen, setChosen] = useState<string[]>([]);

  const toggle = (ids: string[], on: boolean) => {
    const others = chosen.filter(other => !ids.includes(other));
    setChosen(on ? [...others, ...ids] : others);
  };
  const list = (people: Person[]) =>
    people.map(person => (
      <label key={person.id} className="flex min-h-11 items-center gap-3 py-1">
        <input
          type="checkbox"
          name="people"
          value={person.id}
          checked={chosen.includes(person.id)}
          onChange={event => toggle([person.id], event.target.checked)}
          className="size-5 shrink-0 accent-accent"
        />
        <span className="min-w-0 wrap-anywhere">
          {person.name}
          {person.hint && <span className="block text-sm text-muted">{person.hint}</span>}
        </span>
      </label>
    ));

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="eventId" value={eventId} />
      <div key={attempt} className="flex flex-col gap-6">
        {groups.length > 0 && (
          <div role="group" aria-labelledby={`${id}-groups`}>
            <p id={`${id}-groups`} className="font-bold">
              {text.groups}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {groups.map((group, index) => {
                const all = group.memberIds.every(member => chosen.includes(member));
                return (
                  <button
                    key={index}
                    type="button"
                    aria-pressed={all}
                    onClick={() => toggle(group.memberIds, !all)}
                    className="min-h-11 rounded-lg border border-control px-4 text-sm font-bold wrap-anywhere aria-pressed:border-accent aria-pressed:text-accent"
                  >
                    {group.name} ({group.memberIds.length})
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {friends.length > 0 && (
          <fieldset>
            <legend className="font-bold">{text.friends}</legend>
            <div className="mt-1.5 flex flex-col">{list(friends)}</div>
          </fieldset>
        )}
        {friendsOfFriends.length > 0 && (
          <fieldset aria-describedby={`${id}-hint`}>
            <legend className="font-bold">{text.friendsOfFriends}</legend>
            <p id={`${id}-hint`} className="text-sm text-muted">
              {text.friendsOfFriendsHint}
            </p>
            <div className="mt-1.5 flex flex-col">{list(friendsOfFriends)}</div>
          </fieldset>
        )}
      </div>
      {friends.length + friendsOfFriends.length > 0 ? (
        <FormFooter error={error?.message} doneMessage={doneMessage} pending={pending} text={text} />
      ) : (
        // Nothing left to send, but this may still have to say that the last ones were invited.
        <p role="status" className="font-bold empty:hidden">
          {doneMessage}
        </p>
      )}
    </form>
  );
}
