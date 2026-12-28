# Mail Engine

An internal cold-email sending / warmup / unibox tool (Instantly-style), built as:
**Next.js (App Router)** app + a separate **BullMQ worker process**, sharing one
**Postgres** database and one **Redis** instance.

Scope (see conversation that produced this): sending engine + warmup, campaign
sequences, and the unified inbox (Unibox). **Not included**: a 450M-contact lead
database — that's a licensed third-party dataset (Apollo/Clay/etc), not something
to build from scratch; leads here come in via CSV import instead.

## Architecture

```
src/
  app/                    Next.js pages + API routes (the web app: UI, CRUD, OAuth callbacks)
  server/
    mailbox/              MailboxConnector interface + 3 implementations:
                            - smtpImap.ts   (nodemailer + imapflow — works with ANY provider)
                            - google.ts     (Gmail API via OAuth2)
                            - microsoft.ts  (Graph API via OAuth2)
    sending/              Campaign sequence engine: ramp-up schedule, daily
                           caps, mailbox rotation, personalization, tracking
    warmup/                Warmup pool engine: composer, scheduler, send +
                           follow-up (read/reply/spam-rescue) workers, health score
    deliverability/        Seed-panel inbox-placement testing
    unibox/                Inbound mail -> Thread/Message import
    queue/                 BullMQ queue definitions (shared by app + worker)
worker/
  index.ts                Standalone process: every BullMQ Worker + repeatable
                           job registration. Run separately from the web app.
prisma/
  schema.prisma            Full data model (see below)
  seed.ts                  Creates the first admin login
```

### Why a separate worker process

Sending, warmup follow-ups, inbox polling, and health-score recalculation are
all long-running / scheduled background work — they do not belong in a
request/response cycle. `npm run dev` (or `next start`) serves the UI and API;
`npm run worker` is a second, independent Node process that does the actual
sending/polling via BullMQ. Both must be running for the system to do
anything; in production, run them as two separate services (e.g. two
processes on the same box, or two containers).

## One-time setup

1. **Install dependencies**: `npm install`
2. **Postgres + Redis**: no Docker is installed on this machine, so the
   recommended path is free-tier hosted services — no local service install:
   - Postgres: create a free project at https://neon.tech, copy its connection string
   - Redis: create a free database at https://upstash.com, copy its `rediss://` URL
   (Prefer fully local? Install Postgres and Redis as native Windows services via `winget` instead.)
3. **Copy `.env.example` to `.env`** and fill in:
   - `DATABASE_URL`, `REDIS_URL` from step 2
   - `MASTER_ENCRYPTION_KEY`: generate with
     `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`
   - `AUTH_SECRET`: any long random string
4. **Run migrations**: `npm run db:migrate` (creates all tables from `prisma/schema.prisma`)
5. **Create your admin login**:
   ```
   ADMIN_EMAIL=you@yourdomain.com ADMIN_PASSWORD=choose-a-strong-one npm run seed
   ```
6. **Start both processes** (two terminals):
   ```
   npm run dev      # the web app, http://localhost:3000
   npm run worker   # the background job processor — nothing sends/polls without this
   ```

At this point you can log in and add a mailbox via **Mailboxes → + Add
SMTP/IMAP mailbox** with any provider's app-password credentials — that path
works with zero further configuration. Google/Microsoft OAuth need one more
setup step each (below).

## Connecting Gmail / Outlook (OAuth)

Generic SMTP/IMAP (any provider, with an app password) works out of the box.
Gmail and Outlook additionally support OAuth connection, which needs you to
register your own OAuth app once:

**Google** — https://console.cloud.google.com/apis/credentials
1. Create a project, enable the **Gmail API**.
2. Configure the OAuth consent screen (External is fine for testing with your
   own account; add yourself as a test user).
3. Create an OAuth client ID (Web application). Add authorized redirect URI:
   `http://localhost:3000/api/mailboxes/google/callback`
4. Put the client ID/secret into `.env` as `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
5. In the app: **Mailboxes → Connect Google Workspace**.

**Microsoft** — https://portal.azure.com → App registrations
1. New registration. Redirect URI (Web):
   `http://localhost:3000/api/mailboxes/microsoft/callback`
2. API permissions (delegated): `Mail.Send`, `Mail.ReadWrite`, `offline_access`, `User.Read`. Grant admin consent if your tenant requires it.
3. Certificates & secrets → new client secret.
4. Put the client ID/secret into `.env` as `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET`.
5. In the app: **Mailboxes → Connect Microsoft 365**.

## How the warmup engine actually works

1. Create a **Warmup Pool** (`/warmup`) and add 2+ mailboxes to it.
2. Every morning (06:00 UTC, see `worker/index.ts`), `scheduleTodaysWarmup`
   gives each member mailbox a day's worth of exchanges — paired with random
   other pool members, capped by that mailbox's current ramp-adjusted daily
   capacity — spread across the day at randomized times.
3. Each exchange sends varied, natural-sounding content (`warmup/composer.ts`
   — never identical templates; identical repeated content is itself a spam
   signal).
4. Some time later (a randomized "read delay"), the follow-up job logs into
   the **recipient** mailbox, finds the message, **rescues it from spam if it
   landed there**, marks it read, and — with a configurable probability —
   sends a short reply. Replies are the single strongest positive signal
   mailbox providers use for sender reputation.
5. A nightly job recomputes each mailbox's **health score** from its last 14
   days of warmup activity (spam rate, reply rate, failure rate).

New mailboxes never jump straight to their full daily cap — see
`sending/rampSchedule.ts`: `rampStartPerDay` → `dailyCap` over `rampUpDays`,
shared between warmup and real campaign sends via the same per-mailbox daily
counter (`MailboxDailyUsage`).

## Deliverability testing

`/deliverability` → add at least one **seed inbox** per provider you care
about (a plain Gmail account, an Outlook.com account, etc — separate from
your sending mailboxes and from the warmup pool, set up with an app
password), then **Run new test**: it sends a probe from one of your mailboxes
to every seed, waits 5 minutes, then checks which folder each copy landed in.

## Campaigns

`/campaigns` → create a campaign → **Leads** tab: paste CSV
(`email,firstName,lastName,company,title,website,linkedin,phone`, extra
columns become `{{tokenName}}` personalization tokens) → **Editor** tab: add
sequence steps with wait-days and A/B subject/body variants → **Mailboxes**
tab: assign which connected mailboxes this campaign may rotate sends through
→ **Activate**. The worker's `campaign-scheduler` job (every 2 minutes) picks
up due leads and sends via `sendCampaignStep`, which personalizes, injects
open/click tracking + an unsubscribe link, sends through whichever assigned
mailbox has the least recent use and spare capacity today, and schedules the
next step.

## Unibox

`/unibox` — every connected mailbox is polled every 5 minutes
(`unibox/poll.ts`); inbound mail that's a reply to one of our own sends is
filed under **Replies** (and flips that lead's `CampaignLead.status` to
`REPLIED`, which stops the sequence); anything else cold-inbound is
**Unknown senders**. Reply directly from the thread view.

## Security notes

- SMTP/IMAP passwords and OAuth refresh tokens are encrypted at rest
  (AES-256-GCM, `src/server/crypto.ts`) using `MASTER_ENCRYPTION_KEY` — treat
  that key like any other production secret; if it leaks, every stored
  mailbox credential is readable.
- This build has one login role (internal team use, no multi-tenant
  isolation, no billing). If you ever let people outside your team connect
  their own mailboxes through this, that's a different, much bigger project
  (tenant isolation, abuse review, CAN-SPAM/GDPR compliance review, etc) —
  don't repurpose this as-is for that.
- You are responsible for complying with CAN-SPAM/GDPR/etc for whatever you
  send through this tool (sender identification, a working unsubscribe link —
  already included in every campaign email — honoring opt-outs, and not
  harvesting/buying lead lists illegally in your jurisdiction).
