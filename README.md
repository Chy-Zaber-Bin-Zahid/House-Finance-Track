# House Finance Track

A private ledger for a house let out in units. It answers one question for every month of the
year: what came in as rent, what went out as bills, and what was left.

Built for a family house, so it assumes a small number of people who trust each other but still
want a record of who changed what. Everything lives on your own server and your own database.

![The year sheet](docs/screenshots/year.png)

---

## What it does

- **A year on one sheet.** Twelve months, every bill type across the top, every unit down the
  side, with running totals, and each year's revenue, cost and profit against the year before.
- **The year in charts.** Analytics draws the same figures: rent against bills, profit or loss each
  month, profit adding up beside last year's, every year side by side, and each bill through the year.
- **Made for a phone.** No table has to be dragged sideways. The sheet becomes one line a month —
  rent in, bills out, kept — and a tap opens every bill and unit under it.
- **Rent that changes.** Rent is not fixed to a tenant — it belongs to a stretch of months. Put
  it up or down from whichever month it took effect and the earlier months keep the figure they
  were actually let at.
- **Units and tenants kept apart.** A unit outlives its tenants and a tenant outlives the unit
  they rented. They meet in a *tenancy*, which has a start, an optional end, and a rent.
- **Closed years stay closed.** The current year is writable. Any earlier year is read-only
  until someone deliberately unlocks it, and the unlock belongs to that one browser session.
- **Paid, pending, upcoming.** Every figure carries the same three statuses as the owner's sheet:
  paid is settled, pending is billed and owed now, upcoming is not due yet.
- **A bill is for the months you choose.** From one month on, only the months you tick, or every month
  including the previous ones. Only those are ever shown as still to record, and it can be changed later.
- **Two ways to fill it in.** A month at a time, or one bill or unit for all twelve months on one page —
  with one amount for every empty month, when it is the same each time.
- **Tenant files.** Photos and documents (PDF, Word, images) go to object storage, are served only
  through the app behind an access check, and are removed from the bucket when they are deleted or
  replaced.
- **An audit log.** Who changed which figure, when, and what it was before. Owner-only.
- **Accounts with three roles.** The owner runs the house, super-admins keep the sheet, viewers
  can only look.

<p align="center">
  <img src="docs/screenshots/units.png" width="49%" alt="The units screen" />
  <img src="docs/screenshots/audit.png" width="49%" alt="The audit log" />
</p>

---

## Requirements

- **Node 20+** (developed on Node 22)
- **Docker** — for the Postgres 17 container in `docker-compose.yml`. Any Postgres 17 will do if
  you would rather run your own; it needs the `btree_gist` extension, which the first migration
  creates.
- **A Cloudflare R2 bucket** if you want uploaded files to survive
  a restart. You can run without one while you are trying it out — see
  [Files and storage](#files-and-storage).

---

## Quick start

```bash
git clone https://github.com/Chy-Zaber-Bin-Zahid/House-Finance-Track.git
cd House-Finance-Track
npm install

# 1. Configure
cp .env.example .env.local          # then edit it — see the table below
cp .env.example .env.test           # point DATABASE_URL at the *_test database

# 2. Start Postgres (creates both the app and the test database)
docker compose up -d

# 3. Create the tables
set -a && source .env.local && set +a    # drizzle-kit does not read .env.local on its own
npm run db:migrate

# 4. Optional: load the example house — 3 units, 3 tenants, a year of figures
npm run db:seed

# 5. Run it
npm run dev                          # http://localhost:3000
```

Then sign in with the `OWNER_EMAIL` and `OWNER_PASSWORD` you set. That account is created on
first boot and cannot be registered for.

> **The one thing that trips people up:** `drizzle-kit` does not load `.env.local` the way
> `next dev` does, so `npm run db:migrate` fails with `[x] url: ''` unless you export the
> variables first. That is the `set -a && source .env.local && set +a` line above.

---

## Importing the spreadsheet

The app was modelled on a Google Sheet with one tab per year. To bring a year's figures across:

1. In Google Sheets, open the year's tab and use **File → Download → Comma-separated values**.
   Do it for each year you want. The download is named after the tab, e.g.
   `Mirpur House Finance - 2025.csv`, and the importer reads the year from that name.
2. Look before you write — this prints what would change and writes nothing:

   ```bash
   npm run db:import -- "Mirpur House Finance - 2025.csv" "Mirpur House Finance - 2026.csv"
   ```

3. Apply it:

   ```bash
   npm run db:import -- "Mirpur House Finance - 2025.csv" "Mirpur House Finance - 2026.csv" --write
   ```

Columns are matched by heading: `… Bill` columns become bill types, `… Rent` columns are matched to
units by label, and each is followed by its `Status` column (Paid, Pending or Upcoming). The sheet's
own **Total Individual** row is checked against the months, so a misread column stops the import
instead of landing in the ledger.

**Rent needs a tenancy.** The sheet does not record who the tenants were, so rent in a month with no
tenancy covering it is reported and skipped. Either let those units on the units screen first, or
add `--create-tenancies` to have the import create a placeholder tenant for each unbroken run of paid
months (named like `F1(B) tenant from Jul 2025`), then rename them on the tenants screen.

Running it again is safe: cells that already match are left alone. Where the app and the sheet
disagree the sheet wins, and the dry run lists those cells first (`--verbose` shows every one). The
import writes in one transaction and leaves a line per year in the audit log.

---

## Configuration

Copy `.env.example` to `.env.local`. Never commit either file — `.gitignore` excludes `.env*`
apart from the example.

| Variable | Required | What it is |
| --- | --- | --- |
| `DATABASE_URL` | yes | Postgres connection string — on Neon, the **pooled** one. There is no fallback: a migration pointed at a default nobody chose is worse than one that refuses to run. |
| `DATABASE_URL_UNPOOLED` | on Neon | The **direct** connection string. Migrations use it in preference to `DATABASE_URL`, because schema changes do not belong behind a pooler. |
| `DB_PORT` | no | Port the compose service publishes on. Defaults to `5437`, so it does not collide with a Postgres you already run. Keep `DATABASE_URL` in step with it. |
| `OWNER_EMAIL` | yes | The owner account, created once on first boot. |
| `OWNER_PASSWORD` | yes | Read only on that first boot. Changing it here afterwards does nothing — change the password in the app: click your email at the top of any page (or **Change password** in the phone menu). |
| `R2_ACCOUNT_ID` | for files | Cloudflare account id. |
| `R2_ACCESS_KEY_ID` | for files | Token scoped to one bucket. |
| `R2_SECRET_ACCESS_KEY` | for files | " |
| `R2_BUCKET` | for files | Use a separate bucket per environment, so a leaked development credential cannot reach real files. |
| `ALLOW_MEMORY_FILES` | no | Set to `true` to run `next start` without R2 and accept that uploads are lost on restart. |
| `TRUSTED_PROXY_HOPS` | in production | How many proxies sit in front of the app. It decides how far into `X-Forwarded-For` the rate limiter looks. Left unset the header is ignored entirely, callers cannot be told apart, and the per-caller limits do not run — see [Rate limiting](#rate-limiting). **On Vercel: `1`.** |

---

## The screens

| Route | What it is |
| --- | --- |
| `/` | The year — three totals, the whole sheet, and every year against the one before |
| `/analytics` | The year in charts |
| `/month/[year]/[month]` | One month — type the amounts, mark each paid or upcoming |
| `/units` | The units, who is in them, and the letting actions |
| `/tenants` | The people |
| `/tenants/[id]` | One tenant — photo, contact, documents, rent history, notes |
| `/accounts` | Approve people and set their role (owner only) |
| `/audit` | Who changed what (owner only) |

A month is reached by picking one out of the year sheet, so the month you land on is always the
one you pointed at.

---

## Who can do what

| | Viewer | Super-admin | Owner |
| --- | :-: | :-: | :-: |
| Read the sheet | ✅ | ✅ | ✅ |
| Change figures, units, tenants, files | | ✅ | ✅ |
| Unlock a closed year | | ✅ | ✅ |
| Approve accounts, set roles | | | ✅ |
| Read the audit log | | | ✅ |

Anyone can ask for access at `/register`; they land in an `awaiting` state and cannot sign in
until the owner approves them and picks a role. A rejected account never can.

Two rules worth knowing:

- **Authorization lives in the data layer**, not in the route handlers, so a route that forgets
  to check still cannot reach the database unguarded. A test asserts this structurally for every
  handler, including ones added later.
- **The year unlock is per session.** Another super-admin looking at the same year still sees it
  read-only, and the unlock dies with the session.

---

## Rate limiting

Four things are limited. The counters are rows in Postgres, so every instance of the app shares
them — which matters on Vercel, where each request can land on a different short-lived instance:

| Guarded | Limit | Keyed on |
| --- | --- | --- |
| Sign-in | 5 per 15 min | the email |
| Sign-in | 20 per 15 min | the caller's address |
| Registration | 5 per hour | the caller's address |
| Password change | 5 per 15 min | the account |

This is a backstop against **password guessing**, not a defence against a denial
of service. It runs inside the application, so a request has already reached
Node — and often already cost a database round trip — before a counter is
consulted. Anything volumetric has to be stopped in front of the app:
Cloudflare, a WAF, or `limit_req` in nginx.

**The limits keyed on the caller only run when the caller can be identified**,
which needs `TRUSTED_PROXY_HOPS` set to the number of proxies in front of the
app. Without it those limits are skipped rather than applied to everybody at
once — a shared bucket would mean a stranger could spend the household's
allowance and lock everyone out of sign-in, which is the failure a rate limit is
supposed to prevent. The per-email limit still runs either way, and it is the
one that actually protects an account.

On Vercel set `TRUSTED_PROXY_HOPS=1`: Vercel writes `X-Forwarded-For` itself and discards whatever
the visitor sent, so the last entry is the visitor's real address.

Expired counters are swept now and then, and on every server start.

---

## Files and storage

Uploaded photos and documents are stored in R2 and served **only** through the app, which
re-checks the session on every read. A bucket URL for *reading* is never handed to a browser,
because a link handed out would outlive the access of the account that fetched it.

Uploads are the one exception, and only one way round: the app hands the browser a URL that accepts
a single upload of the declared type to a key the app chose, valid for five minutes, then checks the
file arrived and is within 10 MB before recording it. That keeps files clear of Vercel's 4.5 MB
limit on a function's request body. It needs the bucket's CORS rule — see
[Deploying](#2-files-cloudflare-r2).

Deleting a tenant, deleting a file, or replacing a photo all remove the object from the bucket
as well as the row, so storage does not fill with files nothing references.

Without R2 credentials the app falls back to an in-memory store so you can try it out — uploads
work, access rules all still apply, and everything is lost on restart. In production this
fallback is **refused** rather than applied silently, unless you set `ALLOW_MEMORY_FILES=true`.

![The sign-in screen](docs/screenshots/sign-in.jpg)

---

## Working on it

```bash
npm run dev          # dev server
npm run build        # production build
npm start            # run the production build
npm run typecheck    # tsc --noEmit
npm test             # vitest, against the test database
npm run test:watch

npm run db:generate  # write a migration from a schema change
npm run db:migrate   # apply migrations
npm run db:seed      # load the example house (refuses to run twice)
npm run db:import -- <tab>.csv …   # bring a year across from the spreadsheet (dry run without --write)
```

### Migrations

Use `db:generate` then `db:migrate`. **Never `drizzle-kit push`.** The `tenancies` table carries
an `EXCLUDE` constraint and the `btree_gist` extension, hand-written in the first migration
because the schema DSL cannot express them. `push` introspects the live database, sees
constraints it has no way to represent, and offers to drop them.

### Tests

The suite runs against a second database — `docker-compose.yml` creates it — and refuses to run
against one whose name does not mark it as a test database. Point `DATABASE_URL` in `.env.test`
at `..._test` and run:

```bash
npm test
```

It covers the schema's own guarantees (overlap exclusion, cascade behaviour), the data layer,
and a structural check that no route handler is left unguarded.

---

## How it is put together

```
app/          routes — the screens and the JSON API under app/api
components/   the screens and the pieces they share
data/         the data access layer; every authorization check lives here
db/           schema, migrations, seed
lib/          pure helpers shared with the browser (formatting, CSV, types)
test/         suite setup and the cross-cutting assertions
```

- **Next.js 16** (App Router, Turbopack) and **React 19**
- **Postgres 17** via **Drizzle ORM** — the database enforces what it can, including
  non-overlapping tenancies per unit
- **Tailwind CSS 4**, with the palette and radii as theme variables in `app/globals.css`
- **TanStack Query** for server state
- **argon2id** for passwords, sessions as a SHA-256 hash of the cookie token, so a database dump
  yields nothing replayable
- **Vitest** for the tests

Dates are the one place the model is fussy: a tenancy is stored as a Postgres `daterange`, always
half-open `[)`, so a tenancy ending in June and one starting in July touch without overlapping.
The product speaks in months; the extra resolution exists only to let Postgres check overlap.

---

## Deploying

The app runs anywhere Next.js does. These are the steps for **Vercel with Neon**, which is how it
is hosted; for a plain server, provision Postgres 17, set the variables above, run
`npm run db:migrate`, then `npm run build && npm start`.

### 1. Database: Neon

1. Create a Neon project on **Postgres 17**, region **AWS Asia Pacific (Singapore)** — the closest
   to Bangladesh. (Or add Neon from the Vercel Marketplace, which creates the project and sets the
   variables below for you.)
2. Neon gives two connection strings. The **pooled** one (its host has `-pooler` in it) is the
   app's `DATABASE_URL`. The **direct** one is `DATABASE_URL_UNPOOLED`, for migrations.
   Paste them as Neon shows them — the app removes the `channel_binding` setting postgres.js does
   not understand, and turns prepared statements off behind the pooler.
3. Create the tables from your own machine:

   ```bash
   DATABASE_URL_UNPOOLED="postgresql://…neon.tech/neondb?sslmode=require" npm run db:migrate
   ```

   `btree_gist`, which the first migration enables, is available on Neon.
4. Optionally bring the spreadsheet across (see [Importing the spreadsheet](#importing-the-spreadsheet)):

   ```bash
   DATABASE_URL="<the direct string>" npm run db:import -- "…2025.csv" "…2026.csv" --create-tenancies --write
   ```

Neon's free plan pauses the database when it is idle, so the first visit after a quiet spell takes a
second or two longer.

### 2. Files: Cloudflare R2

1. Create a bucket, and an API token with **Object Read & Write** on that bucket only.
2. Give the bucket a **CORS policy** so browsers can upload to it directly. Uploads go straight from
   the browser to R2 — a Vercel function refuses request bodies over 4.5 MB, and a phone photo of an
   ID card can be bigger. In the bucket's Settings → CORS policy:

   ```json
   [
     {
       "AllowedOrigins": ["https://your-app.vercel.app", "http://localhost:3000"],
       "AllowedMethods": ["PUT"],
       "AllowedHeaders": ["content-type"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   Use your real production address. Without this rule, uploads fail with "Could not reach file
   storage".

The app hands the browser a URL that accepts one upload, of the declared type, to a key the app
chose, for five minutes — then checks the file actually arrived and is within 10 MB before recording
it. Files are still only ever *read* through the app, behind the sign-in check.

### 3. Hosting: Vercel

1. Import the repository. Functions run in Singapore (`sin1`), set in `vercel.json`, next to the
   database.
2. Set the environment variables: `DATABASE_URL` and `DATABASE_URL_UNPOOLED` (already there if you
   used the Neon integration), `OWNER_EMAIL`, `OWNER_PASSWORD`, the four `R2_*` values, and
   `TRUSTED_PROXY_HOPS=1`. Do not set `ALLOW_MEMORY_FILES` — on Vercel files kept in memory vanish
   between requests.
3. Deploy, sign in as the owner, and change the password in the app — click your email at the top
   right to reach **Change password**.

The owner account is created on the first start that finds none. Set `OWNER_PASSWORD` to something
real before that first deploy; changing it in Vercel afterwards does nothing.

When a release adds a migration, run `npm run db:migrate` against Neon (step 1.3) before or as it
deploys.

---

## Credits

The sign-in photograph is by [Miłosz Roman](https://unsplash.com/@milosz_roman) on
[Unsplash](https://unsplash.com/photos/1opHGv8iXvg), used under the Unsplash licence. Swap
`public/sign-in.jpg` for your own if you prefer.

## Licence

No licence has been chosen yet, which means default copyright applies and others cannot legally
reuse it. If you want people to use this, add one — [MIT](https://choosealicense.com/licenses/mit/)
is the usual choice for a project like this.
