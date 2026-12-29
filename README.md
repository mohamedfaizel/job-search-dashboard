# Job Search Hunter

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=mohamedfaizel_job-search-dashboard&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=mohamedfaizel_job-search-dashboard)

A full-stack job search dashboard. It pulls live job postings from the
JobHunter API, stores them in PostgreSQL, and shows them in a
sortable, filterable table. You can also add jobs by hand.

> **Status:** step 3 of 4 (dashboard UI). See the [roadmap](#roadmap).

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    web["web (Next.js)<br/>:3001"]
  end
  api["api (NestJS)<br/>:3000"]
  db[(PostgreSQL<br/>:5432)]
  jobhunter[[JobHunter API]]
  web -- GraphQL + uploads --> api
  api -- Prisma --> db
  api -- sync --> jobhunter
```

| App              | What it is                                                               | Port |
| ---------------- | ------------------------------------------------------------------------ | ---- |
| `apps/web`       | The app: Next.js (App Router). Job posts, Tracker, Add jobs, My profile. | 3001 |
| `apps/api`       | NestJS backend. Holds the JobHunter token so it never hits the UI.       | 3000 |
| `apps/storybook` | Storybook: a catalogue of the UI components, used by Chromatic.          | 6006 |
| `packages/data`  | Shared data layer: GraphQL client, TanStack Query hooks, Redux.          |      |

Each screen lives in its own folder under `apps/web/src/features` (`jobs`, `add-jobs`,
`profile`), and `apps/web/src/app` holds the routes: `/jobs`, `/tracker`, `/jobs/add`,
`/profile`, `/login` and `/signup`. `proxy.ts` sends anyone who isn't logged in to `/login`.

**History:** the frontend started as a Vite shell with microfrontends joined by
[Module Federation](https://module-federation.io/). It moved to Next.js screen by screen
(PRs #52 to #55), and the shell and microfrontends were then deleted.

### How the frontend handles data

- **TanStack Query** owns _server_ state: it fetches jobs over GraphQL, caches them, and
  refetches after a change (adding a job, updating a status).
- **Redux Toolkit** owns _UI_ state that more than one screen cares about: the table's
  search, column filters, sort and page.
- Both live in `packages/data`, and the app makes one store and one cache for the browser
  tab, so every screen shares them. Add a job, go back to the table, and it is already there
  with your filters still applied.

Sorting, filtering and paging happen in PostgreSQL (through the API), not in the browser, so
the table stays fast with thousands of jobs.

## Tech stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4,
  TanStack Query + Table, Redux Toolkit, React Hook Form + Zod
- **Backend:** NestJS, GraphQL (Apollo, code-first), Prisma 7, PostgreSQL (Docker)
- **Quality:** ESLint (typescript-eslint, react-hooks, jsx-a11y, import-x), Prettier,
  Husky + lint-staged, GitHub Actions CI
- **Tests:** Vitest + React Testing Library, MSW (mocks the GraphQL API and JobHunter), API
  end-to-end tests against a real PostgreSQL, Storybook + Chromatic visual tests; Playwright
  arrives in step 4
- **Monorepo:** pnpm workspaces + Turborepo

## Getting started

### 1. Install the tools (once)

| Tool                                                                                                                                                         | Why                    | Check it works                         |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | -------------------------------------- |
| [Git](https://git-scm.com/downloads)                                                                                                                         | Version control        | `git --version`                        |
| [Node.js 24 LTS](https://nodejs.org/)                                                                                                                        | Runs JavaScript        | `node --version`                       |
| pnpm (`npm install -g pnpm@10` after installing Node)                                                                                                        | Installs packages      | `pnpm --version`                       |
| PostgreSQL 16 and Redis 7: [Docker Desktop](https://www.docker.com/products/docker-desktop/) **or** a [native install](https://www.postgresql.org/download/) | Database and job queue | `docker --version` or `psql --version` |
| [VS Code](https://code.visualstudio.com/)                                                                                                                    | Editor                 |                                        |

On Windows, if PowerShell says _"running scripts is disabled on this system"_, run
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once. After installing any tool,
restart VS Code so its terminal can find it.

### 2. Get the code

```bash
git clone https://github.com/mohamedfaizel/job-search-dashboard.git
cd job-search-dashboard
pnpm install
```

When VS Code opens the folder, accept the prompt to install the recommended extensions.

### 3. Configure environment variables

```bash
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
```

`.env` is git-ignored. Never commit it. Your JobHunter token does not go there: after you log in,
paste it in **Settings > API keys** (see below).

### 4. Run everything

```bash
pnpm db:up                                 # start PostgreSQL and Redis in Docker
pnpm --filter @jobsearch/api db:deploy     # create the tables (first time, and after pulling new migrations)
pnpm dev                                   # start the api and the web app
```

Open <http://localhost:3001>. Check the API at <http://localhost:3000/health>.

**Log in:** the first time, click _Create an account_. The first account on a server becomes the
**admin**. Every account, admin or not, can add jobs: imports use the JobHunter token each person
saves in **Settings**, so everyone spends their own credits. Jobs are one shared list, so a job is
never paid for twice; statuses, hidden jobs and saved searches are your own. Passwords are stored as argon2 hashes, and the session lives in an httpOnly cookie
for 7 days. Set `JWT_SECRET` in `.env` (see `.env.example`); `ALLOW_SIGNUP=false` closes sign-up.

**Tracker:** give a job a status (Saved, Applied, Interviewing, Offer, Rejected) from the table or
its popup and it lands on your **Tracker** board. Drag cards between columns, or use each card's
status menu (works with a keyboard). Every user has their own statuses and board; _Not applied_
takes a job off the board.

**Hide jobs:** click _Hide_ on any row to drop a job from your table. Only you stop seeing it.
_Hidden jobs (n)_ above the table lists them, with _Unhide_ to bring one back, and _Undo_ right
after hiding fixes a slip.

**My profile** holds your headline, the roles and places you want, your skills and links, and your
**master resume**. Upload a PDF or Word (.docx) file and the API reads the text out of it (scanned
images can't be read). Match scores and tailored resumes start from it.

**Resume** is the Resume builder: your master resume section by section, with the real PDF next to
it. Drag sections and bullets to reorder them, rename, hide (left out of the PDF and prompts), add
or delete sections; changes save on their own and _Undo_ goes back step by step. The first visit
reads your uploaded text into sections by their titles; _Read my resume into sections again_ has an
AI chat prompt that sorts jobs, dates and bullets exactly. Every save writes the resume back as
text, so Fit %, prompts and the Apply kit read the builder's version. The Languages section always
shows your languages from My profile with your real levels. The preview uses your template when
the PDF box runs (`pnpm pdf:up`), otherwise the plain PDF. The **Look** tab next to _Edit_ holds
the template, colour, type, photo, text size, margins, line spacing and compact mode; each change
shows in the PDF straight away and is used for every job's resume.

On _Import from JobHunter_, **Fill from my profile** copies your roles, skills and places
into the search.

The **Add jobs** page has two tabs: _Import jobs_ (the import form, with your saved searches in a
panel beside it, or above it on a phone) and _Add a job by hand_. _Import history_ sits below the
tabs, so it shows on both. Each user sees only the jobs they imported or added: a job two users
import is saved once and listed for both.

**Settings** (the gear in the header) has three tabs:

- _API keys_: paste your JobHunter token. It is stored encrypted (AES-256-GCM, key from
  `SETTINGS_KEY`, else `JWT_SECRET`) and it is never shown again once saved. _Test_ runs a
  one-job search (at most 1 credit) and shows the credits you have left. A token from an older
  `.env` is copied once into the first account's Settings, then `.env` is not read for it again.
  Below it, pick your AI (**Claude** or **OpenAI**) and paste its key and model, for the AI score
  (see Resume-Matcher below) and the copy-and-open buttons. Resume-Matcher's status sits there too.
- _Gmail & Calendar_: connect or remove the Gmail accounts the app reads replies from. _Check now_
  is on the **Tracker**, next to the suggestions it finds. Below, connect Google Calendar so your
  interview dates become calendar events.
- _Notifications_: the 🔔 for new jobs that fit you, and from which Fit %.

**Fill the table:** either open **Add jobs** and use _Import from JobHunter_ (needs your token
in Settings, and each job costs one credit), or load 36 made-up demo jobs for free while the API
is running. The script logs in as your account (PowerShell):

```powershell
$env:SEED_EMAIL="you@example.com"; $env:SEED_PASSWORD="your password"
pnpm --filter @jobsearch/api db:seed
```

**Importing again** only asks JobHunter for postings it found since your last import of the same
search (the _Only jobs new since my last import_ box). Untick it to fetch everything again. A job
is never stored twice: each JobHunter posting has a stable id, saved in a unique `externalId`
column, so a re-import updates the row instead. JobHunter also doesn't charge twice for the same
job in one calendar month.

**Bigger imports:** JobHunter returns jobs newest first, one page at a time. _Jobs per page_ is
capped by your plan (Free 25, Builder/Growth 100, Scale/Business 500) and _Max pages_ limits how
many pages one import fetches. When an import stops with pages left, the panel shows how many jobs
match in total and a **Continue import** button that picks up from the next page.

**Saved searches:** type a name under _Save this search as_ to keep a search. Each saved search
gets a row in the panel beside the form with **Run now**, **Edit** (loads it into the form; save
with the same name to update it) and **⋯** (its schedule and **Delete**). _Import history_ lists the last 20 imports with what each brought in.

**Scheduled imports:** on a saved search row, open **⋯**, pick _Run automatically_ (every hour, every day or
weekdays), a time, and **Save schedule**. While the API is running it checks every minute for due
searches and imports only jobs new since the last run. Times are the API computer's local time. To
protect your credits, a scheduled run is skipped when it could push your total today over
`DAILY_CREDIT_CAP` (default 100 per user, in `.env`). A scheduled search uses its owner's token; the card says why, and the header shows today's usage.
Scheduled runs are tagged in _Import history_.

**Without Docker:** install PostgreSQL 16 and Redis 7 natively (keep ports 5432 and 6379), skip
`pnpm db:up`, and point `.env` at them with the passwords you chose during setup (`REDIS_URL`,
see `.env.example`):

```bash
DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/jobsearch
TEST_DATABASE_URL=postgresql://postgres:YOUR_PASSWORD@localhost:5432/jobsearch_test
```

`db:deploy` creates the database if it doesn't exist yet.

**Background jobs:** every job is saved in PostgreSQL first. The workers get them through BullMQ
queues in Redis, which hold job ids only, so Redis must run (`pnpm db:up` starts it). **Admin › Queues** shows the workers, how long the oldest job waits and given-up jobs.
If Redis lost its data, build and run `queue:rebuild` to fill it again from PostgreSQL. The old
postgres runner was retired: remove any `QUEUE_DRIVER=postgres` line from `.env`.

**People rollout:** Admin › People starts with admins only, then up to 10 chosen accounts. People
for everyone, and Outreach past admins, stay locked until you set `PEOPLE_EVERYONE_UNLOCKED=true`.

### Install the app on your computer or phone (PWA)

The web app is a Progressive Web App: a browser can install it like a normal app, with its own
icon and window. The offline part (a small service worker, `apps/web/public/sw.js`) runs only in a
production build, so try it with:

```bash
pnpm --filter @jobsearch/web build
pnpm --filter @jobsearch/web start   # http://localhost:3001
```

- **Chrome or Edge on your computer:** open the avatar menu, then **Install app** (or use the
  install icon in the address bar).
- **Android (Chrome):** avatar menu, then **Install app**.
- **iPhone (Safari):** tap Share, then **Add to Home Screen**. The avatar menu shows this hint.

A phone only installs apps from an `https://` address, so phone install works once the app is
deployed. Offline, the app shows a short "You're offline" page; your data always comes fresh from
the API.

### Phone app (Expo, apps/mobile)

A native app for Android and iPhone, built with [Expo](https://expo.dev) and React Native. It
uses the same API and the same data hooks (`packages/data`) as the website. You log in with the
same account. It shows your jobs with Fit % and a New badge; tap a job for its details and to
set your tracker status. The 🔔 lists the same notifications as the website's bell (new jobs
from scheduled searches, interview reminders).

**Phone alerts:** the first time you log in, the app asks to send notifications. While the app
is open (or was just in use), it checks every minute and pops up an alert for each new
notification; the app icon shows the unread count, and tapping the alert opens it. Alerts that
come while the app is fully closed show up in the 🔔 next time you open it (push notifications
from a server need a published app build, not Expo Go).

Try it on your own phone:

1. Install **Expo Go** from the Play Store or the App Store.
2. Start the API as usual (`pnpm dev`). Your phone and computer must be on the **same Wi-Fi**.
3. In a second terminal:

   ```bash
   pnpm --filter @jobsearch/mobile start
   ```

4. Scan the QR code: with Expo Go on Android, or with the Camera app on iPhone.

The app finds the API on your computer by itself (the address it loaded the app from, port 3000).
The login screen shows that address. If the phone can't reach it, allow Node.js through the
Windows firewall for private networks. To use another server, put
`EXPO_PUBLIC_API_URL=https://your-server/graphql` in `apps/mobile/.env`. The app finds the website
from it (`api.` becomes `app.`) for "Open on the web" and invite links; set
`EXPO_PUBLIC_WEB_URL` only when your website lives somewhere else.

Without a phone: press `w` in the Expo terminal for a web preview at http://localhost:8081.

Tests: `pnpm --filter @jobsearch/mobile test` (Jest with `jest-expo` and React Native Testing
Library).

### Tailor your resume with Resume-Matcher (optional)

[Resume-Matcher](https://github.com/srbhr/Resume-Matcher) (Apache-2.0) tailors a resume to one job
description: match score, keyword tips, a rewritten resume, a cover letter and PDF export. It runs
as an optional Docker container beside this project:

```bash
pnpm rm:up      # the first run downloads the image, which takes a while
pnpm rm:down    # stop it
```

Its AI runs on **your own key**. In **Settings > API keys**, pick **Claude** or **OpenAI**, paste
your key (from [console.anthropic.com](https://console.anthropic.com) or
[platform.openai.com](https://platform.openai.com/api-keys)) and, if you like, a model
(`claude-sonnet-5-5` and `gpt-5-mini` are the defaults). **Test** lists the provider's models,
which is free, and checks that your key works and your model exists. Each user pays with their
own credits.

Resume-Matcher itself has one AI setting for everyone. So our API keeps a queue: before each AI
run it puts your key and model into Resume-Matcher, and right after, it takes the key out again.
Runs go one at a time, so a run can never use someone else's key; when several people score jobs
at once, the later ones wait a minute or two. An old `ANTHROPIC_API_KEY` in `.env` is copied once
into the first account's Settings and not read again.

The same choice also decides which chat the **copy and open** buttons open (Apply kit, Interview,
the queue, My design, other-language resumes): Claude opens <https://claude.ai/new>, OpenAI opens
<https://chatgpt.com/>. The steps for **Claude in Chrome** stay Claude.

Our API talks to Resume-Matcher at `RESUME_MATCHER_URL` (default `http://localhost:3100`).
**Settings > API keys** shows whether it is running, under your AI key. Resume-Matcher has no logins, so the port is bound
to `127.0.0.1` and the browser never calls it directly. You can still open <http://localhost:3100>
to look around, but don't change its Settings page: our API sets the AI for every run. Its data lives in the `resume-data` Docker volume.

When you upload your resume (PDF or Word) on **My profile**, it is also sent to Resume-Matcher,
which reads it into sections with its AI (one AI call). **Send again** re-sends it. Each user has
one copy there, and the old one is deleted first, because Resume-Matcher keeps at most 5 master
resumes in total. Resume text you typed in by hand isn't sent: Resume-Matcher needs the file.

To score a job, open it on **Job posts** and click **Match my resume**. Resume-Matcher lightly
tailors your resume to the job (its "nudge" prompt: minimal edits) and computes an ATS score from
0 to 100: keywords 40%, skills 20%, job title 15%, sections 15% and date format 10%. That takes a
minute or two and several AI calls, so the API answers at once with a `PENDING` match and the
popup checks back every 3 seconds. The score then shows in the **Match** column, with the missing
keywords and tips in the popup. Each user's scores are their own.

**Tailor my resume** in the same popup goes further: Resume-Matcher rewrites your resume for the
job with its default prompt (more edits than the match), saves it, and writes a cover letter.
It takes one to three minutes and more AI calls than a match. Then **Download resume PDF** and
**Download cover letter PDF** fetch the files through our API (`GET /tailored/{jobId}/resume.pdf`
and `/cover-letter.pdf`), which checks your login and asks Resume-Matcher to print them.
Tailoring again replaces the previous version.

### Connect Gmail (optional)

On **Settings > Gmail** every user can connect their own Gmail accounts (as many as they like). The app reads the last two weeks of mail once an hour, finds replies from companies you applied to, and **suggests** a move on your tracker (a rejection, an interview invitation, an offer). _Check now_ on the **Tracker** reads new mail right away. Nothing changes until you press the button. It is read-only: the app can never send, change or delete mail.

One-time setup (free):

1. Open [console.cloud.google.com](https://console.cloud.google.com), create a project, and enable the **Gmail API** (APIs & Services > Library).
2. **OAuth consent screen**: choose _External_, fill in the app name and your email, add the scope `.../auth/gmail.readonly`, and add the Gmail addresses that will connect under **Test users** (up to 100 while the app is in _Testing_).
3. **Credentials > Create credentials > OAuth client ID**, type _Web application_. Under **Authorized redirect URIs** add `http://localhost:3000/gmail/callback`.
4. Copy the client ID and secret into `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, set `GMAIL_TOKEN_KEY` to a long random string, and restart the API.

Refresh tokens are stored encrypted (AES-256-GCM). Opening this to the public later needs Google's verification for the Gmail read-only scope.

**Follow-up drafts (each user turns them on).** In **Settings › Email**, **Allow drafts** on an address you already connected is a separate Google sign-in that asks only for `.../auth/gmail.compose`, so add that scope on the consent screen too. Every morning the app writes a short follow-up email for each job that shows _Follow up?_ (7 days in Applied with no news) and saves it in that address's Gmail **Drafts**, with no recipient. It never sends anything: you add the address and press Send in Gmail. Each job gets one draft at most. With an AI key the text is written by your AI, otherwise a fixed polite text is used. **Stop drafts** works at once and keeps reading connected.

**Sending outreach emails (off by default).** An admin can switch on **Gmail sending** (`gmailSendRollout`: Off, Admins, chosen accounts; Everyone stays locked like People). Then a user allows sending for an address they already connected: a separate Google sign-in that asks only for `.../auth/gmail.send`, so add that scope on the consent screen too. Nothing goes out unless the user approves that exact message version, and one approval sends at most once. The limits are 20 mails a day, 2 minutes apart, and follow-ups only after 7 days. Turning sending off works at once and keeps reading connected. Public users need Google's verification for the send scope as well. Where to click: **Admin › People › Gmail sending** (the switch and counts), **Settings › Email › Allow sending** (per address), then **Send with Gmail** in a saved email message (website and phone). A send whose result is unknown asks you: _It was sent_ or _Send again_.

### Interviews into Google Calendar (optional)

Uses the same Google client as Gmail. In the Google Cloud project also enable the **Google Calendar API** and add the scope `.../auth/calendar.events` on the consent screen; no new redirect URI is needed. Then each user presses **Continue with Google** on **Settings > Google** (it asks for Calendar too), or **Add Calendar** on their account row if they unticked it. Every interview date set on a job's _Interview_ tab becomes a one-hour event (job link, ad link and your interview prep), moves with the date and is removed when you clear it. Without a connected calendar the _Interview_ tab offers an _Add to Google Calendar_ link instead.

### Resume and cover letter templates (optional)

The resume and cover letter you save for a job download as PDFs in the design you pick on the
**Resume → Look** tab (it was on My profile before; old links go there):

- **Resume templates:** Classic (serif, centred), Modern (accent colour, sans-serif) and Compact
  (tighter, for long careers). All are one column with real text, so applicant tracking systems
  read them. Pick an accent colour, the type and, if you like, a photo.
- **Size and spacing:** text size (9 to 12 pt), margins (10 to 25 mm), line spacing and a compact
  mode, to fit your page limit. _Back to the template's own_ undoes them.
- **Cover letters:** DIN 5008 (the German business letter: address field, date on the right,
  bold subject) for German letters, Modern otherwise, or one of them always.
- **Templates** are small buttons on the Look tab; the PDF next to them shows your resume in the one you pick.
- **My own Word file:** upload your master resume as a `.docx` and it becomes a template too.
  Everything above your first section heading (name, contact, photo) stays exactly as in your
  file; each heading, job, bullet and paragraph below copies the formatting of the matching
  paragraph in your file, with the tailored words in it. Step 3 of the Apply kit then also offers
  a **Word** download you can edit. Its PDF is made with LibreOffice in the same container (with
  fonts that have the same widths as Calibri, Cambria, Arial and Times New Roman); for an exact
  PDF, open the Word file and save it as PDF. Section headings must be their own lines, not in
  a table or text box.

The PDFs are typeset with XeLaTeX in a small Docker container beside the project:

```bash
pnpm pdf:up     # builds the image the first time (a few minutes), then starts it
pnpm pdf:down   # stop it
```

Our API sends it the `.tex` file at `PDF_RENDERER_URL` (default `http://localhost:8090`, bound to
`127.0.0.1`) and gets the PDF back. Then it rewrites the PDF properties: the title (“Mohamed
Faizel – Lebenslauf”) and your name as author, and nothing else. The typesetting program's
Creator and Producer entries and the XMP metadata are removed, and the templates never add hidden
or white text. Without the container, downloads still work as plain PDFs.

For a template, Claude's reply needs a fixed Markdown shape (`# Name`, `## Section`,
`### Job title | Company`, then a `City | dates` line and bullets). The Apply kit prompt asks for
exactly that.

### Skills and keywords without AI

Every job popup starts with a free, instant check that needs no AI and no Resume-Matcher:

- **Title and language** come from JobHunter. For jobs you add by hand, the language is guessed
  from the description with [tinyld](https://github.com/komodojp/tinyld).
- **Skills** are JobHunter's skill tags, checked against your resume text (from **My profile**).
  Different spellings count (`NodeJS` = `node.js`); add more in
  [`apps/api/src/insights/skills.ts`](apps/api/src/insights/skills.ts).
- **Keywords** are the words that make this description stand out from your other jobs
  ([TF-IDF](https://en.wikipedia.org/wiki/Tf%E2%80%93idf)), minus common words in the job's
  language ([stopword](https://github.com/fergiemcdowall/stopword)), generic job-ad words
  (_business, teams, Umsatz, Plattformen_) and the cities of all your jobs. Tools and
  technologies come first.

Red means your resume doesn't mention it, green means it does. Amber, such as **apollo (you have
graphql)**, means it's missing but goes with a skill you have, so it's a fair one to add. The
pairs live in `RELATED` in [`skills.ts`](apps/api/src/insights/skills.ts).

**Your resume covers N%** is our own score, weighted like Resume-Matcher's ATS score so the two
can be compared: keywords 40%, skills 20%, job title 15% (100 when your resume contains the whole
title), sections 15% and dates 10%. Sections and dates always count as full here: this check
doesn't read them, and tailoring doesn't change them. Resume-Matcher's match does check them.

Click **×** on a red term you don't have or that doesn't fit the job. It leaves the prompt and
the score; **all jobs** removes it from every job (handy for a city or company name), **Undo**
puts it back.

**Copy prompt for Claude** copies a ready-made prompt (job title, language, missing skills and
keywords, your resume, the **Skills** from My profile and the job ad) to paste into Claude
desktop or web. Claude then writes a tailored resume on your subscription, so it costs no API
credits. It aims for 85% of the terms and up to three pages. Claude adds a term when your
experience supports it or when it is closely related (Apollo next to GraphQL), and never invents
employers, titles, dates or numbers. It ends with a **Related** list (what it added and why) and
a **Skipped** list for you to check. Tip: put tools you know but left out of your master resume
into **My profile → Skills**. The template is in
[`apps/api/src/insights/prompt.ts`](apps/api/src/insights/prompt.ts).

**German or English resume.** The popup shows **German required (B2)** when the ad is written in
German or asks for German (_Deutschkenntnisse_, _fließend Deutsch_, _fluent German_, _German C1_;
"German is a plus" doesn't count). Then the prompt asks Claude for a German resume, translated
from your one master resume with the ad's own German words. Otherwise it asks for English. Put
your languages with your **real** levels in **My profile → Languages** (e.g. `German A2, English
C1`): the prompt tells Claude to copy them exactly and never raise them. The patterns are in
[`apps/api/src/insights/german.ts`](apps/api/src/insights/german.ts).

**Your resume for this job** brings Claude's answer back. Upload it (PDF, Word, or the text or
Markdown Claude gave you) or paste the text. It is scored exactly like your profile resume, so
you see **Before → After**, which terms it **now covers** and which are **still missing**. It is
kept with the job: **Download** gives you the same file back (pasted text comes as
`resume.txt`), **Replace** swaps it for a new version, and **Delete** removes it. Your profile
resume doesn't change.

## Using the API

Open <http://localhost:3000/graphql> in your browser. It shows Apollo Sandbox, where you can
browse the whole schema and run operations. The schema is also written to
[`apps/api/schema.gql`](apps/api/schema.gql).

**Fetch jobs from JobHunter** (each job fetched costs one JobHunter credit):

```graphql
mutation {
  syncJobs(
    input: { titles: ["frontend"], skills: ["react"], countryCodes: ["DE"], maxAgeDays: 2 }
  ) {
    fetched
    created
    updated
    hasMore
    creditsRemaining
  }
}
```

**Query the table**, with filters, sorting and pages:

```graphql
query {
  jobsPage(
    filter: { skills: ["react"], workplaces: [REMOTE] }
    sort: { field: SALARY, direction: DESC }
    page: 1
    pageSize: 25
  ) {
    total
    items {
      title
      company {
        name
      }
      city
      salaryMinUsd
      salaryMaxUsd
      applicationStatus
    }
  }
}
```

**Add a job by hand** and **track your application**:

```graphql
mutation {
  createJob(input: { title: "Frontend Engineer", companyName: "Acme", skills: ["react"] }) {
    id
  }
}

mutation {
  updateJobStatus(id: "<id from above>", status: APPLIED) {
    id
    applicationStatus
  }
}
```

To look at the raw tables, run `pnpm --filter @jobsearch/api db:studio` and open
<http://localhost:5555>. `Job` holds the postings, `SavedSearch` your saved searches and `SyncRun` one row per import.

### Database changes

The schema lives in [`apps/api/prisma/schema.prisma`](apps/api/prisma/schema.prisma). After
editing it, run `pnpm --filter @jobsearch/api db:migrate` and give the migration a name. That
creates a SQL file under `prisma/migrations` which is committed with your change.

After pulling someone else's schema change, stop `pnpm dev` and run both
`pnpm --filter @jobsearch/api db:migrate` and `pnpm --filter @jobsearch/api exec prisma generate`.
Prisma 7's `migrate dev` no longer regenerates the client, so without the second command the API
fails to compile with errors about missing fields.

## Storybook and visual tests

```bash
pnpm --filter @jobsearch/storybook storybook   # opens http://localhost:6006
```

Storybook shows each component (table, badges, description popup, forms) on its own with
sample data, without the API or database. The stories live in
[`apps/storybook/stories`](apps/storybook/stories).

[Chromatic](https://www.chromatic.com/) screenshots every story on each pull request and
highlights pixel changes. To turn it on: sign in to Chromatic with GitHub, create a project for
this repo, then add its project token as a repository secret named `CHROMATIC_PROJECT_TOKEN`
(GitHub → Settings → Secrets and variables → Actions). Until then the Chromatic workflow skips
itself.

## Code quality (SonarCloud)

[SonarCloud](https://sonarcloud.io/) checks every pull request for bugs, security hotspots,
duplicated code and untested new code, and comments with the result (the "quality gate").
CI runs the tests with coverage (`pnpm test:coverage`), then the scan reads
[`sonar-project.properties`](sonar-project.properties).

To turn it on (free for public repos):

1. Sign in at sonarcloud.io with GitHub and import this repository.
2. In the project, go to Administration → Analysis Method and turn **Automatic Analysis off**
   (CI does the analysis, so it can include test coverage).
3. Copy the token it shows into GitHub → Settings → Secrets and variables → Actions, as a
   secret named `SONAR_TOKEN`. Never commit it.

Until the secret exists, the scan step skips itself.

## Scripts

| Command                                      | What it does                                       |
| -------------------------------------------- | -------------------------------------------------- |
| `pnpm dev`                                   | Run every app in watch mode                        |
| `pnpm build`                                 | Build every app                                    |
| `pnpm test`                                  | Run all unit and component tests                   |
| `pnpm test:coverage`                         | Tests plus a coverage report                       |
| `pnpm test:e2e`                              | API tests against PostgreSQL                       |
| `pnpm --filter @jobsearch/web test:browser`  | First login in a real browser (after `pnpm build`) |
| `pnpm lint`                                  | Lint the whole repo                                |
| `pnpm typecheck`                             | Type-check every app                               |
| `pnpm format`                                | Format all files with Prettier                     |
| `pnpm db:up`/`down`                          | Start or stop PostgreSQL and Redis                 |
| `pnpm rm:up`/`down`                          | Start or stop Resume-Matcher                       |
| `pnpm pdf:up`/`down`                         | Start or stop the PDF renderer                     |
| `pnpm --filter @jobsearch/api start:worker`  | Background jobs only, after a build (`RUN_MODE`)   |
| `pnpm --filter @jobsearch/api queue:rebuild` | Refill BullMQ from Postgres after Redis lost data  |

Run a script for one app with a filter, for example `pnpm --filter @jobsearch/web test`.

A pre-commit hook (Husky + lint-staged) lints and formats the files you commit, so
unformatted code never lands in the repo.

## Claude Code helpers

Three skills for your own job search (`/tailor-resume`, `/triage-new-jobs`, `/fill-apply-queue`), a
nightly job-source check that opens a "Source broken" issue, and two Claude Code scheduled runs
(fix broken sources, check Dependabot PRs). None of them merges, sends or presses Submit. See
[docs/automation/claude-code-runs.md](docs/automation/claude-code-runs.md).

## Roadmap

1. **Foundation:** monorepo, apps, tooling, CI
2. **Backend:** Prisma schema, JobHunter sync into PostgreSQL, GraphQL API
   (jobs query with filters/sorting, add-job and status mutations)
3. **Frontend** (this step): sortable table with column filters, job description popup,
   application status button, add-job form, JobHunter import, TanStack Query + Redux Toolkit,
   Storybook + Chromatic, MSW
4. **End-to-end and publish:** Playwright tests, screenshots, live deploy

Done since: saved and scheduled searches with a daily credit cap.

Later: a Claude-powered resume builder.
