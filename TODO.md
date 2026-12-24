# Growing Together

A small, private social app built around events. You create an account, build your circle of friends, and plan celebrations together: secretly behind the birthday person's back, openly with them, or for yourself. It is funny, lightly roasting, and in English and Greek.

Each event has its own temporary group chats, so nobody collects dozens of dead chat groups in other apps. When the event ends, its data is deleted and only a small text summary remains.

**The one rule that matters most:** in a secret event, the birthday person must not find out before the reveal, through any screen, notification, API response or error message.

## 1. Decisions

### Confirmed

| Topic | Decision |
|---|---|
| Home screen | Upcoming dates in your circle, active events and invitations. No posts, likes or followers. |
| Profile | One profile picture plus personal information |
| Event types | **Secret:** the birthday person knows nothing until the reveal. **Open:** they know and take part from the start. **Self-organised:** an open event where the birthday person is the creator and admin. |
| Occasions | Birthdays, name days, anniversaries, graduations or anything else worth celebrating. An event can be for several people, such as a couple. "The birthday person" in this plan means everyone the event is for, whatever the occasion; the code calls them celebrants. |
| Person of interest | Every event asks who it is for. The app uses this to hide gifts from that person in every event type. |
| Open events | The birthday person has access to everything, including the main chat, except gifts, expenses and the backstage chat. |
| Self-organised events | The birthday person has access to everything except gifts and the backstage chat. They do see expenses, apart from surprise costs. |
| Two chats | Open and self-organised events have a **main chat** for everyone and a **backstage chat** for everyone except the birthday person, for gifts and surprises. Secret events have only the backstage chat. |
| Reveal (secret only) | When an admin completes the event, the birthday person sees the event details, cake, photos and a list of who contributed, without amounts. They never see the chat, gifts, budget or expenses. |
| Admins | The creator is the first admin. Admins can add other admins or hand over the role. They stay admins until the event is deleted. |
| Postpone or cancel | Admins can do either at any time before completion. Postponing moves the deletion date too, and everyone answers again. |
| Deletion | Chat, photos and planning data are deleted 24 hours after completion, or 7 days after the event date if nobody completes, postpones or cancels it. Members can chat until then. |
| History | A small text summary stays: title, date, birthday person, contributors and venue name. Only people who took part can see it. |
| Unpaid debts | Only unpaid balances survive the deletion, until settled or for at most 30 days, with reminders. |
| Friend lists | Visible to your direct friends as name and picture. Anyone can hide themselves from other people's lists. |
| Inviting strangers | An admin can invite friends of friends. For secret events, they must accept before seeing who or what it is for. |
| Auth | Better Auth, with its tables in our Postgres through Drizzle |
| Platform | Installable PWA (one Next.js codebase) |
| Celebrant account | Required in v1. Planning for someone without an account may come later. |
| Photos | Uploads open one day before the event, for "making of" photos. They are deleted with the rest of the event. |
| Audience | Friends first, invite-only. It will go public later, so we avoid choices that would block that. |
| v1 scope | Everything: accounts, friends, dates, reminders, groups, secret events, chat, expenses, gifts/wishlist/cakes, photos, location search |

### Proposed stack

| Need | Choice | Why |
|---|---|---|
| App | Next.js App Router, TypeScript strict | Already familiar; server and client share types |
| Data | Supabase Postgres + Drizzle | Already familiar |
| Validation | Zod | One schema validates input and produces the TypeScript type |
| Server state | Server Components; TanStack Query for chat and other live data | Most data belongs to the server, so Redux would mean keeping a second copy in sync |
| UI state | URL for filters and tabs, `useState` for the rest | Add a store only if a real need appears |
| Styling | Tailwind + shadcn/ui, CSS variables for themes | Accessible base components; a theme is a set of variables |
| Languages | next-intl | Typed message keys, plurals and date formats |
| Realtime | Supabase Realtime, private channels | See "Realtime" below |
| Photos | Supabase Storage, private bucket, signed URLs | Browser uploads directly, avoiding Vercel's request size limit |
| Email / push | Resend / Web Push | Email is the fallback when push is unavailable |
| Places | Google Places, behind our own small interface | Strong coverage in Greece; replaceable later |
| Scheduled jobs | Supabase Cron calling protected API routes | Photo cleanup must run hourly; check Vercel plan limits before using Vercel Cron instead |
| Tests | Vitest, Playwright, axe | Permissions, full user flows, accessibility |

### Open questions

The plan uses the default until you change it.

| # | Question | Default |
|---|---|---|
| 1 | Do events that are cancelled, or never completed, appear in history? | No. They are deleted completely, so an old secret cannot surface later. |
| 2 | What counts as contributing? | Being a member of the event. Members can opt out of the list and the history. |
| 3 | Can a late-joining member read earlier messages? | Yes |
| 4 | Can an event change type? | No. Secret to open would expose the old chat, and open to secret makes no sense. Cancel and create a new one. |
| 5 | Can an invite be used with a different email address? | No. The verified email must match. |
| 6 | Is birth year visible to friends? | Optional, hidden by default |
| 7 | Does "book" mean booking inside the app? | No. We show the phone number, website and map link. |
| 8 | Sign-in methods? | Email + password, and Google |
| 9 | Can an admin remove another admin? | Yes, but an active event must always keep at least one |
| 10 | Does the birthday person know that a backstage chat exists? | The app never shows it or its activity to them. They may still guess, because it is a known feature. |
| 11 | What happens to photos already uploaded when an event is postponed? | They stay. Uploads pause until one day before the new date. |
| 12 | What is the minimum age for the public version? | Decide before Phase 10, with legal advice |

## 2. Architecture

### Data model (first draft)

- **People:** Better Auth tables, `profiles` (picture, language, theme, timezone, roast level, `hidden_from_friend_lists`), `friendships`, `invitations`
- **Dates:** `special_dates` (birthday, name day, custom), `reminder_preferences`, `notifications`, `push_subscriptions`
- **Groups:** `groups`, `group_members`
- **Events:** `events` (visibility: `secret`, `open`; status: `planning`, `completed`, `cancelled`; `event_date`, `completed_at`, `purge_at`), `event_participants` (role: `admin`, `member`; `is_celebrant`; `show_as_contributor`), `event_invitations`
- **Chat:** `chats` (kind: `main`, `backstage`), `messages`, `message_reads`
- **Planning:** `venue_options`, `cake_options`, `gift_ideas`, `votes`, `wishlist_items`
- **Money:** `expenses` (`is_surprise`), `expense_shares`, `settlements`
- **Photos:** `photos` (storage path, uploader, stage: `making_of`, `party`)
- **Kept after deletion:** `event_history`, `event_history_people`, `open_balances`
- **Safety:** `reports`, `blocks`

A **group** is a private label a person puts on their own friends, such as "family". Only its owner can see it, and nobody is told that they are in one. An **event** has its own participant list, copied from one of the creator's groups. For secret events, the birthday person is left out of the invitations. Being in a group never grants access to an event. Groups have no chat; only events do.

### Permissions (ABAC)

Role-based access asks "is this user a member?". Attribute-based access also looks at the resource and its state. We need that because access depends on three attributes together: the user's role, whether they are the birthday person, and the event's visibility and status.

All rules live in one pure function, `can(user, action, resource)`:

**People who are not the birthday person:**

| Action | Admin | Member | Outsider |
|---|---|---|---|
| Know the event exists, see details and contributors | Yes | Yes | No |
| Read and send messages in both chats | Yes | Yes | No |
| See gifts, budget and expenses | Yes | Yes | No |
| See and upload photos, while the album is open | Yes | Yes | No |
| Answer whether they're coming; use the checklist, with hidden tasks | Yes | Yes | No |
| Leave, while it is being planned | Yes | Yes | No |
| Invite or remove members, manage admins | Yes | No | No |
| Remove other people's photos and messages | Yes | No | No |
| Complete, postpone or cancel, before completion | Yes | No | No |
| See the history after deletion | Yes | Yes | No |

**The birthday person:**

| Action | Secret, before reveal | Secret, after reveal | Open | Self-organised (admin) |
|---|---|---|---|---|
| Know the event exists, see details | **No** | Yes | Yes | Yes |
| See the contributor list, without amounts | **No** | Yes | Yes | Yes |
| Use the main chat | n/a | n/a | Yes | Yes |
| Use the backstage chat, or see that it has activity | **No** | **No** | **No** | **No** |
| See and upload photos, while the album is open | **No** | Yes | Yes | Yes |
| Answer whether they're coming; use the checklist | **No** | No | Yes | Yes |
| See tasks that are hidden from them | **No** | **No** | **No** | **No** |
| See gifts, gift budget and surprise costs | **No** | **No** | **No** | **No** |
| See other expenses | **No** | **No** | **No** | Yes |
| Use admin actions | No | No | No | Yes |

Two rules cover most of this:

1. **Gifts and the backstage chat are always hidden from the birthday person**, even when they are an admin. This check runs before any admin check.
2. **Surprise costs are marked separately.** This covers gifts and anything else planned backstage. In a self-organised event, the birthday person's list, totals and balances leave them out completely. A total that does not add up would give the gift away.

A database constraint stops the birthday person from being an admin of a secret event.

**Backstage moderation:** a birthday person who is an admin cannot moderate a chat they cannot see. Other admins can. If there are none, members can delete their own messages and report others.

For a secret event, a person with a pending invitation sees only who invited them and a neutral message. Notifications are neutral for every event, because the birthday person may see somebody else's phone. For an open event, they also see who it is for and the date. They count as an outsider until they accept.

- Every query goes through a server-only data access layer that calls `can()`. Hiding a button is not a permission check.
- List queries filter in SQL, so hidden rows never leave the database.
- "Not allowed" and "does not exist" both return the same 404. A 403 would confirm that the event exists. In this Next.js version, the browser draws the `notFound()` message and a page that has started streaming keeps status 200, so event pages show the same "not found" content for both cases, and the nosy test compares the full responses.
- Enable RLS on every table with no public policies. This blocks Supabase's public Data API; Drizzle connects on the server with a role that bypasses RLS, so `can()` is the real guard there.

### Event lifecycle

| Stage | Trigger | What happens |
|---|---|---|
| Planning | Event created | Members chat and plan. In a secret event, nothing is visible to the birthday person. |
| Postponed | An admin picks a new date | The event stays in planning. The album opening, reminders and deletion date move with it, and everyone who knows about the event is notified. |
| Album opens | One day before the event date | Members can add "making of" photos, with a warning that the birthday person will see them. |
| Completed | An admin confirms, from the day of the event on | The history summary is saved and a 24-hour countdown starts. In a secret event, the birthday person gets the reveal. Admins stay, but can no longer postpone or cancel. |
| Deleted | `purge_at` is reached | Everything except the history summary and unpaid balances is deleted, including admin roles. |

If nobody completes the event, admins get reminders with three buttons: complete, postpone or cancel. With no answer, it is deleted 7 days after the event date. A cancelled event is deleted too. Neither is revealed or saved in history. Unpaid balances still survive.

**One deadline:** `purge_at` belongs to the event, so everything disappears together and late uploads do not extend it.

**Deletion order:** delete photo files, save unpaid balances, then delete the event row. Foreign keys with `ON DELETE CASCADE` remove the chat and planning rows. Files go first because the database rows hold their paths: if the job fails halfway, the next run can still find what is left. Each step must be safe to repeat.

Leaks to test explicitly: notifications, link previews, cached pages, the PWA's offline cache, and invitations to friends of friends, and backstage unread counts or notifications.

### Friend lists and secrecy

Inviting the birthday person's other friends is useful, but everyone invited is one more person who could spoil the surprise. So:

- Invitations to secret events never name the birthday person. The admin is warned before inviting someone they do not know.
- Declining reveals nothing. Accepting a secret event shows a clear "this is a secret" message first.
- The birthday person cannot be invited to their own secret event. The error shown to an admin is clear; nothing is sent.
- Taking part in an event together does not make people friends.
- Blocked people cannot see or invite each other.

### Realtime

Supabase does not recognise Better Auth sessions. The plan:

1. The client sends a message to our server, which checks `can()` and saves it.
2. The server broadcasts a ping containing only the message ID.
3. Clients fetch the message through our API, which checks `can()` again.

Each chat has its own channel, and the birthday person is never given a token for the backstage one.

Because pings contain no text, an outdated connection cannot leak a conversation. Joining a private channel still requires a short-lived token that Supabase accepts, so task 4.1 tests this before we build on it.

## 3. Tasks

Work from top to bottom. Each phase ends with something deployed and usable.

### Phase 0: Foundation

- [x] 0.1 Create the Next.js app with strict TypeScript, ESLint and Prettier
- [x] 0.2 Create the production Supabase project; connect with TLS and a verified certificate
- [x] 0.3 Set up Drizzle and the migration workflow; validate environment variables with Zod at startup.
- [x] 0.4 Deploy to Vercel from `main` only, in Frankfurt. Preview deployments stay off until they have their own test database
- [x] 0.5 Add CI: type check, lint, tests, build
- [x] 0.6 Set up next-intl with English and Greek; CI fails on missing keys
- [x] 0.7 Build the theme system with two themes and the basic layout
- [ ] 0.8 Add error tracking that excludes message text and personal data
- [x] 0.9 Set up a local Postgres for development and tests; keep the production address in a separate file that only `db:migrate:production` uses

**Done when:** an empty bilingual, themed page is live and CI passes.

### Phase 1: Accounts and friends

- [x] 1.1 Set up Better Auth: email + password, verification, password reset. Sign-up stays closed unless `ALLOW_OPEN_SIGN_UP=true`, until invitations exist
- [x] 1.2 Add Google sign-in. It opens an existing account with the same email only if both Google and we have confirmed the address
- [x] 1.3 Review session security: cookie flags, expiry, revocation, CSRF (`tests/session-security.test.ts`)
- [x] 1.4 Add rate limits to sign-in, sign-up and password reset, counted in Postgres (`src/lib/rate-limit.ts`)
- [x] 1.5a Build onboarding and profile: name, birthday, language, theme, roast level
- [ ] 1.5b Add the profile picture: Supabase Storage, private bucket
- [x] 1.6 Email invitations: random token stored as a hash, single use, expires in 7 days, limited per sender and per address. Accepting one makes the two people friends, and is the only way to get an account while sign-up is closed
- [x] 1.7 Decline, cancel and resend invitations; remove or block a friend. The other person is never told
- [x] 1.8 Show friend lists to direct friends, with the option to hide yourself
- [x] 1.9 **Resend setup**, needed before inviting anyone: until then `onboarding@resend.dev` only delivers to the Resend account's own address
  - Create a separate Resend account for Growing Together, so its email allowance and sender reputation stay apart from other projects
  - Buy a domain and verify it in Resend (SPF and DKIM records)
  - Create an API key with sending access, limited to that domain; delete the temporary "All domains" key
  - In Vercel, update `RESEND_API_KEY` and `EMAIL_FROM` (`Growing Together <hello@the-domain>`); if the app moves to the domain, update `BETTER_AUTH_URL` too
  - Redeploy, then check that a verification email reaches an address outside the Resend account

**Done when:** you can invite a real friend and they appear in your list.

### Phase 2: Dates, reminders and groups

- [x] 2.1 Add birthdays, name days and custom dates; build the home screen with upcoming dates
- [x] 2.2 Handle 29 February, timezones, and Greek name days that move with Easter (such as St George)
- [x] 2.3 Create groups and manage their members (private to the person who creates them)
- [x] 2.4 Make the app installable: manifest, icons, service worker
- [x] 2.5 Add push notifications, with instructions for iPhone users to install the app first
- [x] 2.6 Build the daily reminder job: protected by a secret, and safe to run twice without duplicates
- [x] 2.7 Add reminder preferences: days before, push or email, mute

**Done when:** a reminder reaches a real phone once, on the right day.

### Phase 3: Secret events (the core)

- [x] 3.1 Write `can()` and unit-test every cell of the permissions table (`src/lib/permissions.ts`)
- [x] 3.2 Build the data access layer; block direct database imports elsewhere with a lint rule (`src/lib/events.ts` and the `event-*.ts` files next to it)
- [x] 3.3 Create an event: ask who it is for (a friend or me), secret or open, date and members. "Me" is always open. The creator becomes admin. Members are chosen with the invitations in 3.6
- [x] 3.4 Add a database constraint: the birthday person can never be an admin of a secret event
- [x] 3.5 Build the event page, RSVP and planning checklist
- [x] 3.6 Invite friends and friends of friends; show neutral details until they accept
- [x] 3.7 Add admin actions: remove members, add or remove admins, postpone, cancel, complete
- [x] 3.8 Keep at least one admin until the event is deleted, including when an admin leaves or deletes their account (a database trigger: whoever joined first takes over, the birthday person only if nobody else is left)
- [x] 3.9 Build the reveal for secret events: status change, notification, contributor list without amounts, confetti
- [x] 3.10 Save the history summary on completion; build the history page
- [ ] 3.11 Build the hourly deletion job, with complete, postpone and cancel reminders to admins, and failure alerts
- [ ] 3.12 Write the Playwright "nosy birthday person" test: try every page and endpoint in secret, open and self-organised events

**Done when:** the nosy test passes. Every later phase must extend it.

### Phase 4: Chat

- [ ] 4.1 Spike: private Supabase channel with a Better Auth user. If it fails, use short polling for v1
- [ ] 4.2 Send and list messages with cursor pagination; create the right chats for each event type
- [ ] 4.3 Add live updates through pings; fetch missed messages after reconnecting
- [ ] 4.4 Add optimistic sending with failed and retry states, without duplicates
- [ ] 4.5 Add unread counts, edit and delete your own messages
- [ ] 4.6 Add push notifications; use neutral text for secret events, so a lock screen never spoils the surprise
- [ ] 4.7 Make chat accessible: screen reader announcements, focus and keyboard use
- [ ] 4.8 Make the two chats hard to confuse: different colour and name, and "Maria can see this" or "Hidden from Maria" above the message box
- [ ] 4.9 Extend the nosy test: backstage messages, pings, unread counts and notifications never reach the birthday person
- [ ] 4.10 Show when the chat will be deleted; test that deletion leaves no messages behind

**Done when:** you and two friends can plan and reveal an event on real phones, and the chat is gone afterwards.

### Phase 5: Gifts, wishlist and cakes

- [ ] 5.1 Personal wishlist and sweet preferences, including allergies, on the profile
- [ ] 5.2 Gift ideas with link, price and votes; compare the total with the budget
- [ ] 5.3 Mark a gift as "I'm buying this", never visible to the celebrant
- [ ] 5.4 Cake suggestions and voting
- [ ] 5.5 Share a gift idea to the backstage chat, never to the main one
- [ ] 5.6 Extend the nosy test: gifts stay hidden in all three event types, even from a birthday person who is an admin

### Phase 6: Expenses

- [ ] 6.1 Add expenses with equal or custom splits; store money as integer cents
- [ ] 6.2 Split remainders fairly, so shares always add up to the exact total
- [ ] 6.3 Show balances and suggest the fewest practical payments
- [ ] 6.4 Mark a debt as settled, confirmed by the person receiving the money
- [ ] 6.5 Extend the nosy test: expenses reach the birthday person only in self-organised events, and never include surprise costs or totals
- [ ] 6.6 Unit-test the calculations; keep a log of edits until the event is deleted
- [ ] 6.7 Keep only unpaid balances after deletion; send reminders and remove them after 30 days

### Phase 7: Venues

- [ ] 7.1 Create a restricted Places API key; set a quota and billing alert
- [ ] 7.2 Build debounced search through our server
- [ ] 7.3 Save venue options and vote; check Google's storage rules (keep the place ID, refetch details). The admin types the venue name saved in history
- [ ] 7.4 Add phone, website and map links, plus manual entry ("Nikos's balcony")

### Phase 8: Party photos

- [ ] 8.1 Resize photos in the browser and remove location metadata
- [ ] 8.2 Upload directly with a signed URL; check permission, file type, size and count
- [ ] 8.3 Open uploads one day before the event, in the event's timezone; label photos "making of" or "party"
- [ ] 8.4 Build the album with short-lived signed URLs and a countdown after completion
- [ ] 8.5 Save to device with the share sheet or a download; remind everyone before the album is deleted
- [ ] 8.6 Stop serving photos at `purge_at`; add photo files to the deletion job through the Storage API
- [ ] 8.7 Let people delete their own photos, and admins delete any photo in the event
- [ ] 8.8 Remove uploads that were never finished
- [ ] 8.9 Extend the nosy test: no photo of a secret event is reachable before the reveal

### Phase 9: Personality and friends launch

- [ ] 9.1 Write the roasting copy separately in English and Greek; jokes rarely survive translation
- [ ] 9.2 Add roast levels (mild, spicy, off); avoid looks, health, money and relationships
- [ ] 9.3 Design an original logo with a 90s sitcom feel, without copying the Friends logo
- [ ] 9.4 Add the remaining themes and check contrast in each
- [ ] 9.5 Run an accessibility audit: axe, keyboard, and a screen reader
- [ ] 9.6 Measure LCP, INP and CLS on a mid-range phone and fix what fails
- [ ] 9.7 Run a security review: permissions, headers, rate limits, dependencies, secrets
- [ ] 9.8 Add account deletion, data export and a privacy page (GDPR); include history entries and how long backups keep deleted data
- [ ] 9.9 Test restoring a database backup
- [ ] 9.10 Run one real birthday with a small group, then fix what they report

### Phase 10: Public launch (after v1)

- [ ] 10.1 Check the name "Growing Together" for trademarks, domains and app names. Do this early, before investing in branding
- [ ] 10.2 Check licences for fonts, icons, images and sounds; use no Friends names, quotes, fonts or artwork
- [ ] 10.3 Add reporting for messages, photos and users, plus a moderator review process. Keep a copy of reported content until reviewed, because events delete themselves
- [ ] 10.4 Write terms, a privacy policy and the minimum age rule, with legal review
- [ ] 10.5 Check that each provider's plan and terms allow public or commercial use, including Vercel, Supabase, Resend and Google Places
- [ ] 10.6 Add abuse protection for open sign-up, invitation spam and uploads
- [ ] 10.7 Load-test, then turn off invite-only sign-up with a setting

### After v1: AI features

- [ ] A.1 Gift suggestions from wishlist, interests and budget (structured output)
- [ ] A.2 Roast generator for birthday cards in English and Greek, streamed into the UI
- [ ] A.3 Planning assistant that can add tasks or venues, using tool calls that go through `can()`
- [ ] A.4 Per-user limits, cost tracking and a small quality test set

## 4. Main risks

| Risk | Response |
|---|---|
| The surprise leaks | One permission function, the nosy test in CI, neutral notifications |
| Realtime does not work well with Better Auth | Test it first in 4.1; polling is the fallback |
| v1 is large | Phases 0 to 4 are already a usable app. Share it with friends then, and release the rest gradually. |
| Gifts leak through expense totals or an admin birthday person | Birthday person check before the admin check, separate surprise costs |
| Someone posts a surprise in the main chat by mistake | Clear visual difference, audience label above the message box, quick delete |
| Friends of friends spoil the surprise or get spammed | Neutral invitations, acceptance first, blocking, rate limits |
| Reminders or event deletion silently stop | Failure alerts, and jobs that can safely run again |
| Going public exposes legal or branding problems | Original branding from the start, early name check, Phase 10 |
| Places API costs | Quota, billing alert, debounced search |

## 5. Original notes

Friends App (Growing old together?)
- Logo reference to friends tv series
- Create account invite friends via email 
- add birthday, name days special event's dates etc
- Allow to send reminders for birthdays 
- Allow to create separate group of friends for occasions
- book or search locations to make parties
- split birthday expenses 
- allow friends in a group to make secret chat about a friend to organize a birthday event
- gift ideas, suggestions, budget 
- allow the birthday person to suggest a variety of things he needs(optional)
- suggest cakes or sweet preferences
- multiple color themes
- I want the app to have a Funny friendly roasting style 
- English and Greek languages
- Each person can take some photos of the party and upload it in a common file / delete after 24 hours but allow to save in device
- set a date for the occasion and start planning. Only after the occasion is marked completed bu the admin allow the birthday person to have access to the chat and event without reading the previous conversation(editable by members)
- have admin for each group chat(the one who initiates)
