// How many days before a date people hear about it.
export const DEFAULT_DAYS_BEFORE = [0, 7];

// Reminders go out in the daytime where the person lives. The job runs every hour, so a run that was missed at 9 is
// made up for later, but not at night.
export const FIRST_HOUR = 9;
export const LAST_HOUR = 20;
