# rally

<p align="center">
  <img src="public/favicon.png" alt="Rally logo" width="160" />
</p>

<h1 align="center">Rally</h1>

<p align="center">
  <a href="https://rally.mesnc.workers.dev">rally.com</a>
</p>

<p align="center">
  <em>Build habits. Build consistency. Build together.</em>
</p>

---

## What is Rally?

Rally is a habit tracker you share with friends.

You create a room, add habits and invite people. Everyone ticks their own boxes and can see how the others are doing. Rooms come in two modes:

- **Mutual:** everyone can add habits and tick their own boxes.
- **Managed:** one admin sets the habits and the others tick them.

### How to use it

1. **Sign up.** Pick a username, email and password.
2. **Start a room.** Give it a name (required), choose a mode and add your habits, each on the days you want, as a one-off "Once" habit that stays on the list until you tick it, or as a goal of "X a week" or "Y a month" (calendar weeks and months). A goal is done after that many ticks, then it waits for the next week or month; if the period ends first it counts as missed.
3. **Invite friends.** An invite link joins straight away. An invite code needs a member’s approval.
4. **Tick your boxes.** You can tick today and yesterday.
5. **Look back.** Browse room history (heatmap or table) and your own stats, and export your data as CSV with one row per day and one column per habit. Archive habits and bring them back, or delete them for good.
6. **Connect.** Follow people, keep your profile public or private, and block accounts when needed.
7. **Make it yours.** Switch between `EN` / `TR` and light / dark theme. On a phone the menu becomes a side drawer.

---

## Getting started

**Requirements:** Node.js 22 or newer.

```bash
git clone https://github.com/melisalevli/rally.git
cd rally
npm install
npm run build

cd worker
npm install
npm run db:local
npm run dev        # API on http://localhost:8787
```

In a second terminal, from the project root:

```bash
npm run dev        # app on http://localhost:5173
```

To test password reset emails locally, create `worker/.dev.vars` (never commit it):

```
BREVO_API_KEY=your-key
MAIL_FROM=Rally <your-verified-sender>
APP_URL=http://localhost:5173
```

### Tests

```bash
cd worker
npm test
```

---

## How it works (technical)

### Stack

| Piece | Choice |
| --- | --- |
| UI | React 18 + TypeScript |
| Build tool | Vite 5 |
| API | [Hono](https://hono.dev) on Cloudflare Workers |
| Database | Cloudflare D1 (SQLite) |
| Email | [Brevo](https://www.brevo.com) (password reset) |
| Hosting | Cloudflare Workers with static assets |

One Worker serves both the API (`/api/*`) and the built frontend.

### Security

- Passwords are hashed with salted PBKDF2-SHA256.
- Sessions use `HttpOnly` cookies, and only hashes of session IDs are stored.
- Password reset links work once and expire after 30 minutes.
- Sign-up, login and signed-in write requests are rate limited.
- Room access and permissions are checked on the server.

---

## Design

Rally uses a warm, small palette: **berry** `#B52B70`, **ivory** `#F7F0E1`, **green** `#78A98A` and **ink** `#292630`.

**Typography.** Headings are set in **Fraunces** and body text in **Instrument Sans**.

**Shapes.** Rounded pill buttons and a soft gradient orb in the header.

---

## Deployment: Cloudflare Workers

| Setting | Value |
| --- | --- |
| Root directory | `worker` |
| Build command | `cd .. && npm ci && npm run build` |
| Deploy command | `npx wrangler deploy` |

For your own copy:

1. Create a D1 database (`npx wrangler d1 create rally`) and put its ID in `worker/wrangler.toml`.
2. In `worker/`, create the tables once with `npm run db:remote`.
3. Set `APP_URL` in `wrangler.toml` to your own address.
4. Add the secrets `BREVO_API_KEY` and `MAIL_FROM` with `npx wrangler secret put`.

`worker/schema.sql` describes the current database. `worker/migrations/` is for future changes only: add a numbered file (next is `0005`) and run `npx wrangler d1 migrations apply rally --remote` after deploying.

---