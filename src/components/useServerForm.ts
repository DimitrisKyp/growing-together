import { useActionState, useEffect, useRef } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

// For forms that stay on the page after they are sent.
export function useServerForm(action: (state: FormState, data: FormData) => Promise<FormState>) {
  // `attempt` counts answers from the server. Use it as the key around the fields: React resets a form after its action,
  // and a <select> then forgets a changed defaultValue. A new key builds the fields again with the right values.
  const [{ state, attempt }, formAction, pending] = useActionState(
    async (previous: { state: FormState; attempt: number }, data: FormData) => ({
      state: await action(previous.state, data),
      attempt: previous.attempt + 1,
    }),
    { state: IDLE, attempt: 0 },
  );
  const formRef = useRef<HTMLFormElement>(null);

  // After a failed attempt, move to the first problem, so keyboard and screen reader users don't have to look for it.
  useEffect(() => {
    if (state.status !== "error") return;
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-message]')?.focus();
  }, [state]);

  return {
    formRef,
    formAction,
    pending,
    attempt,
    error: state.status === "error" ? state : undefined,
    doneMessage: state.status === "done" && !pending ? state.message : "",
  };
}
