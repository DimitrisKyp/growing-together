# Growing Together

Plan birthdays with your friends: secretly, openly, or for yourself. The plan and the rules are in [TODO.md](TODO.md).

## Run it

Needs Node 26.

```bash
npm install
cp .env.example .env.local   # then fill in the database addresses
npm run dev
```

Open http://localhost:3000. It sends you to `/en` or `/el`.

## Commands

| Command | What it does |
|---|---|
| `npm run lint` / `npm run typecheck` / `npm test` | The checks CI runs |
| `npm run format` | Formats the code |
| `npm run build` | Production build |
| `npm run db:generate` | Writes a migration from changes in `src/db/schema` |
| `npm run db:migrate` | Applies migrations to the database in `.env.local` (**production**, until task 0.9 is done) |

## Where things are

| Folder | Contents |
|---|---|
| `messages/` | All texts, one file per language. A missing text fails the tests. |
| `src/app/[locale]/` | Pages |
| `src/i18n/` | Language setup. Import `Link` from here, not from Next.js. |
| `src/db/` | Database connection and tables |
| `src/lib/env-schema.ts` | Required environment variables, checked when the server starts |
| `src/app/globals.css` | Themes |
