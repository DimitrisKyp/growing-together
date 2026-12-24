"use client";

import { useActionState, useEffect, useId, useRef, type ReactNode } from "react";
import { IDLE, type FormState } from "@/lib/form-state";

export type Field = {
  name: string;
  label: string;
  type: "text" | "email" | "password";
  autoComplete: string;
  minLength?: number;
  maxLength?: number;
  hint?: string;
  defaultValue?: string;
  readOnly?: boolean;
};

type Props = {
  action: (state: FormState, data: FormData) => Promise<FormState>;
  fields: Field[];
  // Sent with the form but not shown, such as the language or a reset token.
  hidden?: Record<string, string>;
  submitLabel: ReactNode;
  pendingLabel: string;
  // For a button next to the page's main one.
  secondary?: boolean;
  // Keeps the form after a success, ready for the next one.
  keepAfterDone?: boolean;
  // Shown under the success message, such as a link to sign in.
  afterDone?: ReactNode;
};

// One form for sign-in, sign-up and the password pages. The browser's own checks (required, type="email",
// minLength) give instant feedback; the Server Action checks everything again, because those can be skipped.
export function AuthForm({ action, fields, hidden = {}, submitLabel, pendingLabel, secondary, keepAfterDone, afterDone }: Props) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();

  // After a failed attempt, move focus to the first wrong field, or to the message, so keyboard and
  // screen reader users land on the problem instead of an unchanged button.
  useEffect(() => {
    if (state.status !== "error") return;
    const target = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-message]');
    target?.focus();
  }, [state]);

  if (state.status === "done" && !keepAfterDone) {
    return (
      <div role="status" className="rounded-2xl border border-border bg-surface p-5">
        <p>{state.message}</p>
        {afterDone}
      </div>
    );
  }

  const error = state.status === "error" ? state : undefined;

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-5">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}

      {fields.map(field => {
        const fieldError = error?.fieldErrors?.[field.name];
        const hintId = field.hint ? `${id}-${field.name}-hint` : undefined;
        const errorId = fieldError ? `${id}-${field.name}-error` : undefined;

        return (
          <div key={field.name} className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-${field.name}`} className="font-bold">
              {field.label}
            </label>
            <input
              id={`${id}-${field.name}`}
              name={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              required
              minLength={field.minLength}
              maxLength={field.maxLength}
              // React resets a form after its action; this puts back what was typed (never a password).
              defaultValue={field.type === "password" ? undefined : (error?.values?.[field.name] ?? field.defaultValue)}
              readOnly={field.readOnly}
              aria-invalid={fieldError ? true : undefined}
              aria-describedby={[errorId, hintId].filter(Boolean).join(" ") || undefined}
              className="min-h-11 rounded-lg border border-control bg-surface px-3 text-foreground read-only:text-muted aria-invalid:border-danger"
            />
            {fieldError && (
              <p id={errorId} className="text-sm font-bold text-danger">
                {fieldError}
              </p>
            )}
            {field.hint && (
              <p id={hintId} className="text-sm text-muted">
                {field.hint}
              </p>
            )}
          </div>
        );
      })}

      {/* role="alert" is announced as soon as the text appears. tabIndex lets the effect above focus it. */}
      {error?.message && (
        <p role="alert" data-form-message tabIndex={-1} className="font-bold text-danger outline-none">
          {error.message}
        </p>
      )}

      {/* Always in the page, because screen readers announce changes inside a status, not one that appears. */}
      {keepAfterDone && (
        <p role="status" className="font-bold wrap-anywhere empty:hidden">
          {state.status === "done" && !pending ? state.message : ""}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className={`flex min-h-11 items-center justify-center gap-3 rounded-lg px-5 font-bold disabled:opacity-70 ${
          secondary ? "border border-control bg-surface text-foreground" : "bg-accent text-on-accent"
        }`}
      >
        {pending ? pendingLabel : submitLabel}
      </button>
    </form>
  );
}
