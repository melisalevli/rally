# Rally: technical reference

This document describes how Rally works: the architecture, request flows, API, data model, rules, calculations and the reasons behind the design choices.

## 1. System overview

```
 Browser (React single-page app, hash routes)
    |  /api/...   (JSON, session cookie)
    v
 +--------------------------------------------------------+
 |  Cloudflare Worker (one Hono app)                      |
 |    security headers   every response                   |
 |    csrf()             /api/*                           |
 |    need()             session check + write limit      |
 |    index.ts           routes, validation, rules, SQL   |
 |    auth.ts            hashing, tokens, invite codes    |
 |    mail.ts            password reset email             |
 +--------------------------------------------------------+
    |                      |                     |
    v                      v                     v
 D1 (SQLite)          static assets          Brevo API
```

One Worker serves both the API and the built frontend. `run_worker_first` is on, so every request passes through the Worker; anything that is not an API route is handed to the static assets binding, with single-page-application fallback.

## 2. Request lifecycle

1. **Headers.** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` and `Referrer-Policy: no-referrer` are added to every response.
2. **CSRF check.** Hono's `csrf()` refuses cross-site form-style requests to `/api/*`.
3. **Authentication.** Protected routes read the `sid` cookie, hash it and look for an unexpired session.
4. **Write limit.** Signed-in requests other than `GET` and `HEAD` share a per-user limit.
5. **Route.** Input is validated, permissions are checked and D1 is queried with bound parameters.

Errors have the shape `{"error": "<code>"}`. The frontend translates the code.

| Status | Meaning |
| --- | --- |
| 400 | invalid input or a date that is not allowed |
| 401 | not signed in, or wrong credentials |
| 403 | signed in, but not permitted |
| 404 | not found, or hidden from this user |
| 409 | conflict, such as a taken username or existing membership |
| 429 | rate limited |

## 3. Authentication

**Passwords** are 8 to 128 characters, hashed, 100,000 iterations (the Workers limit noted in `auth.ts`) and a random 16-byte salt.

**Sessions** use a random 32-byte token in an `HttpOnly`, `SameSite=Lax` cookie, marked `Secure` over HTTPS, valid for 30 days. The database stores only the SHA-256 of the token. Expired sessions are deleted when a new session starts.

**Password reset**

```
POST /api/password/forgot  -> always {"ok": true}
   (after the response) find user -> check limits -> store token hash -> send mail
POST /api/password/reset   -> consume token -> set password -> end all sessions
```

The answer is the same whether or not the email has an account, and the mail is sent after the response. A link works once and expires after 30 minutes.

**Changing the password** requires the current one and signs out every other session.

## 4. API reference

All paths start with `/api`. Routes marked *public* need no session.

### Account

| Method and path | Purpose |
| --- | --- |
| `POST /signup` (public) | `username`, `email`, `password` |
| `POST /login` (public) | `username`, `password` |
| `POST /logout` (public) | end the current session |
| `POST /password/forgot` (public) | `email`, `lang` |
| `POST /password/reset` (public) | `token`, `password` |
| `GET /me`, `PATCH /me` | read or edit the profile (display name, username, colour, visibility) |
| `POST /me/password` | `current`, `next` |
| `POST /me/delete` | delete the account and its data |
| `GET /me/history` | data for the profile statistics |
| `GET /me/social` | follower counts and pending requests |

### Rooms, habits and check-ins

| Method and path | Purpose |
| --- | --- |
| `GET /rooms`, `POST /rooms` | list or create |
| `GET /rooms/:id`, `PATCH /rooms/:id` | read or edit |
| `PATCH /rooms/:id/me` | count this room on my profile |
| `POST /rooms/:id/leave`, `/delete`, `/archive/delete` | leave, close, or remove from my archive |
| `POST /rooms/:id/transfer-admin` | hand over a managed room |
| `POST /rooms/:id/remove/:user` | remove a member |
| `GET /rooms/:id/invite`, `POST /rooms/:id/invite/renew` | read or replace the code and link |
| `POST /join` | join with `token` or `code` |
| `POST /rooms/:id/members/:user/:decision` | approve or reject a join request |
| `POST /rooms/:id/invite-response` | answer a direct invite |
| `POST /rooms/:id/habits`, `PATCH /habits/:id` | add, edit or archive habits |
| `POST /habits/:id/unarchive` | bring an archived habit back |
| `POST /habits/:id/delete` | delete a habit for good, with all its versions and ticks |
| `POST /habits/:id/checkin` | toggle a tick |
| `GET /rooms/:id/checkins?from=&to=` | ticks in a date range of up to 62 days |

### Social and notifications

| Method and path | Purpose |
| --- | --- |
| `GET /users/search?q=` | username prefix search, up to 10 results |
| `GET /users/:username` | profile |
| `GET /users/:username/history` | statistics, if visible to me |
| `GET /users/:username/follows/:kind` | followers or following |
| `GET /users/:username/invitable` | my rooms they can be invited to |
| `POST /users/:username/follow`, `/unfollow`, `/remove-follower` | manage follows |
| `POST /users/:username/block`, `/unblock` | manage blocks |
| `POST /users/:username/invite` | invite a friend to a room |
| `POST /follow-requests/:user/:decision` | answer a follow request |
| `GET /friends`, `GET /blocks` | lists |
| `GET /notifications`, `POST /notifications/read` | notifications |

## 5. Data model

| Table | Holds |
| --- | --- |
| `users` | account and profile |
| `sessions` | hashed session tokens |
| `rooms` | name, icon, mode |
| `room_members` | role, status (`pending`, `active`, `archived`), tracking window |
| `invites` | one code and one link token per room |
| `habits` | versioned habits, weekday mask, `once` flag, `per` and `target` (week / month goals), assignees |
| `checkins` | one row per habit, user and date |
| `follows`, `blocks` | social relations |
| `room_invites_direct` | invites sent to a friend |
| `notifications` | type and JSON payload |
| `rate_limits` | counters |
| `password_resets` | hashed reset tokens |

Dates are `YYYY-MM-DD` text and timestamps are Unix milliseconds. Weekdays are a bit mask: bit 0 is Monday, bit 6 is Sunday, and 127 means every day. The full definition is in `worker/schema.sql`.

## 6. Rooms and permissions

| Action | Mutual room | Managed room |
| --- | --- | --- |
| Edit room and habits (including archive, unarchive and delete) | any member | admin |
| Tick | each member, own boxes | non-admin members, own boxes |
| Remove a member, renew invite | any member | admin |
| Delete the room | any member | admin |

- The mode is chosen when the room is created.
- In managed rooms, a habit can be for every non-admin member or for selected members.
- The admin role can be handed over once. If the admin deletes their account, the longest-standing active member takes over.
- An admin cannot leave while other members remain.
- Outsiders get 404, so a room's existence is not revealed. Members without permission get 403.

**Joining**

| Way in | Result |
| --- | --- |
| Invite link | active immediately |
| Invite code | pending until an active member approves |
| Direct invite from a friend | active when accepted |

Removing a member replaces the room's code and link. Leaving, removal and room deletion archive the membership, so each person keeps their own history until they delete it.

## 7. Habits and check-ins

**Dates.** The client sends its local date, which the server accepts only if it is within one day of the UTC date. A tick can be set or removed for today or yesterday.

**Habit versions.** Editing a habit on a later day archives the old row and inserts a new one with the same `origin_id`, so past days keep their old title and schedule. An edit on the day the version started changes it in place.

**Tracking window.** Habits count for a member on dates in `[from, to)`. `from` is `track_from` or the join date. `to` is the earlier of `track_to` and `left_at`. A managed-room admin has an empty window until the role is handed over.

**A check-in is accepted** only when the user is an active member, the habit applies to them, the date is in their window and the habit is scheduled for that weekday.

**Once habits.** A habit created with the "Once" option (`habits.once = 1`, weekday mask left at 127) has no schedule. It stays on a member's list until they tick it, and the server accepts a single check-in per member for it, ignoring the weekday (`409 already_done` after that). The tick date is the completion date: the habit still shows, ticked, on that day and is gone from the next one. Editing a once habit changes it in place, unless its type changes, which creates a new version.

**Week and month goals ("X a week", "Y a month").** A habit with `per = 'week'` or `'month'` and a `target` (1 to 7, or 1 to 31) is a goal for each calendar week (Monday to Sunday) or calendar month, not a rolling 7 or 30 days. It is created once and returns at the start of every period. The goal is reached with `target` ticks on different days of the period; each tick is a normal check-in (`once = 0`, `days = 127`, the weekday is ignored). Once the goal is reached the habit leaves the list for the rest of the period (it still shows, ticked, on the day it was reached), and a further tick in that period is refused (`409 already_done`). `per` and `once` exclude each other, and `target` is required with `per` (otherwise `invalid_habit`). Editing a goal changes it in place; switching it to another kind of habit creates a new version. Nothing is stored for Completed or Missed: both are worked out from the ticks (see Statistics). Room responses carry `pticks` (user id to their ticks of the last 62 days) for these habits.

**Archive, unarchive and delete.** Archiving ends the current version (`archived_at`). Unarchiving a once habit reopens it in place. Unarchiving any other habit inserts a new version that starts today, so past days keep their old schedule. Deleting removes every version of the habit (all rows with the same `origin_id`) and all their check-ins. Room responses list the active habits and, separately, the archived ones (the last version of each archived habit).

## 8. Statistics

Profile statistics are calculated in the browser (`stats.ts`) from `/me/history`.

- **Day items:** every habit that was active, scheduled and counted for the user that day. A once habit is not an item until it is ticked; then it counts as done on the day it was ticked. Until then it is neither a success nor a failure.
- **Completion rate:** completed items divided by all items.
- **Perfect day:** every item that day is done.
- **Streak:** consecutive perfect days. Days with nothing scheduled are skipped, and an unfinished today does not break the streak.
- **Week and month goals:** each period is one item. Reached: Completed, dated the day of the last needed tick, counted at once. Not reached when the period is over (from the first day of the next week or month): Missed, dated the period's last day. A period in progress counts as neither. A goal created or joined mid-period starts with that period and keeps the full target; archiving a goal or leaving the room before the period ends adds no Missed.
- **Breakdowns:** totals per month and per category.

Other people's statistics include only rooms they chose to count on their profile, and exclude room names and habit titles.

## 9. Social rules

- Following a public account is immediate. Following a private account creates a request.
- A private profile's history and follow lists are visible only to the owner and accepted followers.
- Friends are people who follow each other. Only friends can be invited directly.
- Blocking removes follows and direct invites in both directions, hides profiles and activity from each other, and prevents joining a room with an active member on the other side of a block.

## 10. Rate limiting

Counters are fixed windows stored in D1, updated with a single upsert.

| Action | Limit | Per |
| --- | --- | --- |
| Sign up | 5 per hour | IP |
| Log in | 20 per 15 min | IP |
| Log in | 10 per 15 min | username |
| Forgot password | 5 per hour | IP |
| Reset mail | 3 per hour | account |
| Reset mail | 280 per 24 h | whole app |
| Reset password | 10 per hour | IP |
| Change password | 5 per 15 min | user |
| Join | 10 per 10 min | user |
| User search | 60 per minute | user |
| Follow | 60 per 10 min | user |
| Direct invite | 20 per 10 min | user |
| All signed-in writes | 120 per minute | user |

The visitor IP comes from `CF-Connecting-IP`. The app-wide mail cap stays below Brevo's free daily allowance.

## 11. Frontend

React 18 and TypeScript, built with Vite.

- **Routing** uses the URL hash, for example `#rooms`, `#room/<id>`, `#u/<username>` and `#join/<token>`.
- **State** lives in a store context (data and actions) and an app context (language and theme).
- **Optimistic ticks:** a box changes at once and reverts if the request fails.
- **Notifications** are fetched every 20 seconds and when the window regains focus.
- **Profile edits** are saved 600 ms after the last change. The Save button saves at once and shows "Saved" (disabled) until the next change; Room settings does the same.
- **Phones (width up to 820 px):** the navigation becomes a side menu opened by a hamburger button (Rooms, Today, Profile, Search username, Settings). The bell sits beside the hamburger, search opens as a pop-up, and pop-ups are centred with a close button. The menu and pop-ups are rendered into `document.body`, so they are never hidden behind the page header. The Today header is compact. Wider screens keep the top bar.
- **CSV export** is built in the browser: the profile export has one row per day and one column per habit (yes, no, or empty when the habit did not count; a title shared by two rooms gets the room name added). Room history has a heatmap and a table. The Yesterday button belongs to the heatmap view; the table can edit only today and yesterday. Values that a spreadsheet could read as a formula are prefixed with `'`.
- **Languages:** English and Turkish.

## 12. Deployment and configuration

| Name | Kind | Purpose |
| --- | --- | --- |
| `DB` | D1 binding | database |
| `ASSETS` | assets binding | built frontend |
| `APP_URL` | variable | base address for reset links |
| `BREVO_API_KEY` | secret | sending mail |
| `MAIL_FROM` | secret | verified sender |

Build settings are listed in the README. Deploying does not change the database: run `schema.sql` once on a new database. `schema.sql` is the source of truth for the current structure and `worker/migrations/` is kept (empty) for future changes: add `0005_name.sql`, update `schema.sql` to match, deploy, then run `npx wrangler d1 migrations apply rally --remote`. Deploy first, because a migration that drops a column would break the old code. If a change was ever applied by hand, record it in `d1_migrations` or run the files directly. Secrets are never committed.

## 13. Testing

`cd worker && npm test` compiles the Worker and runs it in Node 22+ against in-memory SQLite through a small D1 stand-in. The tests cover managed rooms, blocking, password reset, account rules, habits (once habits, unarchive, delete) and security protections. There are no frontend tests.

## 14. Design decisions and trade-offs

- **One Worker for app and API:** one deployment and one origin, so no CORS setup is needed.
- **D1 for rate limits:** no extra service, at the cost of a database write per limited request.
- **Versioned habits:** more rows, but history stays accurate after edits.
- **Archiving instead of deleting rooms:** members do not lose their history because someone else left or closed a room.
- **Statistics in the browser:** simple server code, though the work grows with the length of a user's history.

## 15. Limitations

- Language and theme are not remembered after a reload.
- Notifications use polling, not push.
- Only today and yesterday can be edited.
- A once habit can be ticked only once per member; there is no way to untick it after the day has passed.
