export const CONTROL = "min-h-11 rounded-lg border border-control bg-surface px-3 text-foreground aria-invalid:border-danger";
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1));

type Props = {
  names: { day: string; month: string };
  text: Record<"day" | "month" | "choose", string>;
  months: { value: string; label: string }[];
  values: { day?: string; month?: string };
  errorId?: string;
  // Lets the browser fill in a birthday, and stops an empty one from being sent.
  birthday?: boolean;
};

// Two lists, not a date picker: these dates have no year, and scrolling a calendar back to 1987 is no fun.
export function DayMonthFields({ names, text, months, values, errorId, birthday }: Props) {
  const shared = {
    required: birthday,
    "aria-invalid": errorId ? true : undefined,
    "aria-describedby": errorId,
    className: `${CONTROL} w-full`,
  } as const;

  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        {text.day}
        <select name={names.day} autoComplete={birthday ? "bday-day" : "off"} defaultValue={values.day ?? ""} {...shared}>
          <option value="">{text.choose}</option>
          {DAYS.map(day => (
            <option key={day}>{day}</option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        {text.month}
        <select name={names.month} autoComplete={birthday ? "bday-month" : "off"} defaultValue={values.month ?? ""} {...shared}>
          <option value="">{text.choose}</option>
          {months.map(month => (
            <option key={month.value} value={month.value}>
              {month.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
