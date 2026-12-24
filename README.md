# Growing Together

Plan birthdays, name days, anniversaries and other celebrations with your friends: secretly, openly, or for yourself. The plan and the rules are in [TODO.md](TODO.md).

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

## Reminders

`POST /api/jobs/reminders` sends everybody the reminders of their day. It can run as often as you like: nobody gets the same day twice. It must run every hour, because 9 in the morning is a different moment in every time zone.

To set it up in production, once:

1. Make a secret with `openssl rand -base64 32` and add it in Vercel as `CRON_SECRET`.
2. In Supabase, open Database > Extensions and turn on `pg_cron` and `pg_net`.
3. In the SQL editor, run this with your own secret and domain. The secret is kept in Supabase's Vault, not in the job's text:

```sql
select vault.create_secret('YOUR-CRON-SECRET', 'cron_secret');

select cron.schedule('send-reminders', '5 * * * *', $$
  select net.http_post(
    url := 'https://YOUR-DOMAIN/api/jobs/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    timeout_milliseconds := 60000
  )
$$);
```

To see the last answers: `select status_code, content, created from net._http_response order by created desc limit 5;`

To try it on your PC, with `npm run dev` running and `CRON_SECRET` in `.env.local`:

```bash
curl -X POST -H "Authorization: Bearer YOUR-LOCAL-SECRET" http://localhost:3000/api/jobs/reminders
```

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
