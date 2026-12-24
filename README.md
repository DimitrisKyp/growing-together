# Growing Together

Plan birthdays with your friends: secretly, openly, or for yourself. The plan and the rules are in [TODO.md](TODO.md).

## Run it

Needs Node 26 and PostgreSQL 17 installed (on Windows; set `PG_BIN` if it is in another folder).

```bash
npm install
cp .env.example .env.local
npm run db:init              # creates a local database and fills in .env.local
npm run dev
```

After restarting the PC, run `npm run db:start` first.

Then apply migrations with `npm run db:migrate`. Emails (sign-up links, password resets) are printed in the `npm run dev` terminal instead of being sent.

Open http://localhost:3000. It sends you to `/en` or `/el`.

`npm test` needs the local database running too: some tests use, and wipe, a separate test database.

## Release a database change

Merging to `main` deploys the code but does not change the database. When adding tables or columns, run `npm run db:migrate:production` **before** merging. When removing or renaming them, first deploy code that no longer uses the old ones.

## Commands

| Command | What it does |
|---|---|
| `npm run lint` / `npm run typecheck` / `npm test` | The checks CI runs |
| `npm run format` | Formats the code |
| `npm run build` | Production build |
| `npm run db:generate` | Writes a migration from changes in `src/db/schema` |
| `npm run db:migrate` | Applies migrations to the **local** database; refuses any other |
| `npm run db:migrate:production` | Applies migrations to **production**, using the address in `.env.production-db` |
| `npm run db:start` / `db:stop` / `db:status` | Controls the local database server |

## Where things are

| Folder | Contents |
|---|---|
| `messages/` | All texts, one file per language. A missing text fails the tests. |
| `src/app/[locale]/` | Pages |
| `src/i18n/` | Language setup. Import `Link` from here, not from Next.js. |
| `src/db/` | Database connection and tables |
| `src/lib/env-schema.ts` | Required environment variables, checked when the server starts |
| `src/app/globals.css` | Themes |
