// What a form's Server Action returns to the browser. Everything in it is visible to the user, so it holds
// translated texts and the values they typed, never passwords or anything from the database.
export type FormState =
  | { status: "idle" }
  | { status: "done"; message: string }
  | {
      status: "error";
      message?: string;
      fieldErrors?: Record<string, string>;
      // Typed values to show again after an error. Passwords are never sent back.
      values?: Record<string, string>;
    };

export const IDLE: FormState = { status: "idle" };
