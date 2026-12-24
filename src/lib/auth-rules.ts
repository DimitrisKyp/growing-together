// Shared by the server (Better Auth, Zod) and the forms (minLength), so both always agree.

// NIST SP 800-63B asks for at least 15 characters when a password is the only factor, and 8 with a second one.
// 12 is our middle ground for a small friends app; long passphrases are welcome up to the maximum.
export const PASSWORD_MIN_LENGTH = 12;
// Keeps hashing a single password cheap, so nobody can slow the server down with huge ones.
export const PASSWORD_MAX_LENGTH = 128;
export const NAME_MAX_LENGTH = 60;

// People open this app now and then, around birthdays, so a visit keeps them signed in for another 30 days.
// That is acceptable because sessions are in the database: signing out or resetting the password ends them at once.
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
// Extends a session at most once a day, instead of writing to the database on every visit.
export const SESSION_REFRESH_SECONDS = 24 * 60 * 60;

// How long the links in emails work.
export const VERIFY_EMAIL_LINK_SECONDS = 24 * 60 * 60;
export const RESET_PASSWORD_LINK_SECONDS = 60 * 60;
