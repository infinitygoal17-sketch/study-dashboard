# Study dashboard · داشبورد جدول المذاكرة

An interactive, date-aware study schedule built backwards from five exam dates. Single static site, no build step.

## Pages

Five pages, reached from the icon rail (a bottom bar on phones): **الرئيسية** (today), **الجدول** (the full plan), **المواد** (subjects), **التقدم** (progress), **الإعدادات** (settings). The schedule is the second button, right after home. Each page has its own URL (`#/home`, `#/schedule`, …), so the browser back button works.

## What it does

- **Home** — what is on you today, per subject, with the amount (pages / units) and a tick for each item. Ticks are saved in `localStorage` and survive a reload. Plus the stat tiles and the next few days.
- **Schedule** — every day from day one to the last exam, in order, with what is due and the kind of day.
- **Subjects** — the six subject cards: study and revision bars, exam date, days left.
- **Progress** — the overall ring, the load chart (daily / weekly / cumulative) and the activity log.
- **Three kinds of day, visibly different** — new material, mixed revision, and the dedicated run-in revision that belongs to the next exam only (nothing new on those days). Exam days are marked with the paper and its time.
- **Stats** — subjects finished, pages left, today's items, streak.
- **Chart** — study load across the plan (daily / weekly / cumulative), planned vs. done.
- **Ring** — overall progress through the whole plan.
- **Subject cards** — two bars each (study and revision), the exam date, the days left, and a red pill when a subject is falling behind its exam.
- **Table** — the day-by-day schedule with a tick per item.
- **Settings** — study hours per day, reading pace, and every exam date is editable (the plan re-lays itself out).

## The content

Six subjects: 215 pages + 6 English units.

| Subject | Content | Pages | Exam |
|---|---|---|---|
| تفسير | سورة النور 26 · الحج والأحزاب 52 | 78 | 5 يناير |
| أدب | ملف الأدب | 40 | 10 يناير |
| بلاغة | ملف البلاغة | 37 | 10 يناير |
| أحوال وميراث | الأحوال والميراث | 52 | 3 يناير |
| دعوة | الدعوة | 8 | 12 يناير |
| إنجليزي | 6 units, one a day + daily review | — | 14 يناير |

Order and constraints (21 Dec voice note): تفسير first and finished by 22 Dec; then أدب, then بلاغة, then ميراث; ميراث and دعوة start the following week (Saturday at the earliest); English runs alongside everything, one unit a day with repeated review.

Deadlines: all new material finishes before the exams begin, a full revision pass over every subject finishes before the first paper, and the two days before each exam are that subject's revision only.

## Accounts

Anyone can sign in with Google (top-right button, or the avatar in the rail, or the account card in Settings). The sign-in runs on the same Supabase project as the MedKey students dashboard, with the Google provider, and each person's dashboard state is one row in `public.study_progress` guarded by row-level security: a user can only read and write their own row. Signed out, the dashboard still works and keeps progress in that browser's `localStorage`; signing in for the first time adopts that local progress and then syncs it.

## Design

- Burgundy and black, glassmorphism panels, icon rail, stat tiles, soft shadows.
- Two themes: the dark one is the default, and a light variant keeps the same burgundy identity. Both still shift with the time of day. The toggle sits in the top bar and in Settings, and the choice follows the account.
- The palette shifts with the device clock: dawn, morning, noon, evening, night.
- RTL Arabic, phone-first: the rail becomes a bottom bar under 860 px.

## Files

- `index.html` — shell
- `styles.css` — palettes, glass, layout
- `plan.js` — content model, exam dates, and the deadline-aware generator (pure functions, also runnable in node)
- `app.js` — state, rendering, interactions
- `auth.js` — Google sign-in and per-user sync

## Run locally

```bash
python3 -m http.server 8080
```
