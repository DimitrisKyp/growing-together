type Props = { error?: string; doneMessage: string; pending: boolean; text: Record<"submit" | "pending", string> };

// The end of a form that uses useServerForm: what went wrong or right, and the button.
export function FormFooter({ error, doneMessage, pending, text }: Props) {
  return (
    <>
      {error && (
        <p role="alert" data-form-message tabIndex={-1} className="font-bold text-danger outline-none">
          {error}
        </p>
      )}
      {/* Always in the page, because screen readers announce changes inside a status, not one that appears. */}
      <p role="status" className="font-bold empty:hidden">
        {doneMessage}
      </p>
      <button type="submit" disabled={pending} className="min-h-11 rounded-lg bg-accent px-5 font-bold text-on-accent disabled:opacity-70">
        {pending ? text.pending : text.submit}
      </button>
    </>
  );
}
