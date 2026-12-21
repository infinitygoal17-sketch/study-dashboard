# Study dashboard · داشبورد جدول المذاكرة

An interactive, date-aware study schedule for six subjects, built as a single static site (no build step).

## What it does

- **Today view** — what is on you today per subject, with the amount (pages / units) and a tick box for each item. Ticks are saved in `localStorage` and survive a reload.
- **Schedule view** — the whole plan day by day, grouped into weeks, with past days marked as done or behind.
- **Progress view** — pages done per subject against the total, plus overall progress and the countdown to the end of the plan.
- **Settings** — study hours per day (1–10) and reading pace (light / steady / fast). Changing either re-lays the remaining work from today.
- **Catch-up** — "لمّ الفوات" folds whatever is unfinished from past days back into the days ahead.

## The plan it encodes

Six subjects, 215 pages + 6 English units:

| Subject | Content | Pages |
|---|---|---|
| تفسير | سورة النور 26 · الحج والأحزاب 52 | 78 |
| أدب | ملف الأدب | 40 |
| بلاغة | ملف البلاغة | 37 |
| أحوال وميراث | الأحوال والميراث | 52 |
| دعوة | الدعوة | 8 |
| إنجليزي | 6 units, one per day + repeated review | — |

Order and constraints (from the 21 Dec voice note):

1. تفسير first and finished by 22 Dec: النور on 21 Dec, الحج والأحزاب on 22 Dec.
2. Then أدب, then بلاغة, then ميراث.
3. ميراث and دعوة start the following week — Saturday 26 Dec at the earliest, Sunday 27 Dec at the latest.
4. English runs alongside everything, one unit a day from 21 Dec, with vocabulary + grammar review built into every later day.

## Design

- Burgundy and black, glassmorphism panels (`backdrop-filter` blur + translucent gradients).
- The palette shifts with the device clock: dawn, morning, noon, evening, night.
- RTL Arabic, phone-first layout with a bottom tab bar under 720 px.

## Files

- `index.html` — shell and views
- `styles.css` — palettes, glass, layout
- `plan.js` — content model and the day-by-day generator (pure functions, also runnable in node)
- `app.js` — state, rendering, interactions

## Run locally

```bash
python3 -m http.server 8080
```
