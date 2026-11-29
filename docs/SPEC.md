# Spec — «رئيس التحرير» news aggregator

Status: built and running in production. Last reviewed: 2026-11-29.

## Problem statement

An Egyptian reader wants all the important news from trusted sources in one place,
without hopping between dozens of sites. They want to tailor their sources, save what
matters to them, follow their football, and get breaking news straight away.

## Solution

An Arabic (RTL) mobile app called «رئيس التحرير» ("Editor-in-Chief") that collects news
from Arabic and Egyptian outlets (RSS + Google News RSS) and shows it in a feed
balanced across sources, with categories, trending, search and same-story grouping.
Accounts add followed sources, a personal feed, saved articles, reactions and keyword
alerts. Articles open in a native reader built from the publisher's page, with an
ad-cleaned in-app browser as the fallback. A football section carries fixtures, live
scores, tables and per-match alerts. A twice-daily AI digest summarises the most
important stories. Push goes through Firebase Cloud Messaging directly.

## User stories

1. As a reader, I want a briefing from trusted sources in one place, to save time.
2. As a reader, I want to see the source and publication time on every item, so I can
   trust it and judge how fresh it is.
3. As a reader, I want to read the full article inside the app, for a smooth
   experience, and to hear it read aloud.
4. As a reader, I want to browse by category (Egypt, economy, sport, health,
   technology, misc).
5. As a reader, I want to see what is trending.
6. As a reader, I want a source page with all of that source's news.
7. As a reader, I want breaking news marked clearly and pushed to me.
8. As a user, I want an account with email and password, to keep my preferences.
9. As a new user, I want to verify my email with a link, so my account is real.
10. As a user, I want to follow or unfollow a source with one button.
11. As a user, I want a personal feed of the sources I follow.
12. As a user, I want to save an article to read later.
13. As a reader, I want to search the news in Arabic (normalising hamza forms and
    diacritics).
14. As a user, I want to choose "breaking only" or "all news" notifications, or none.
15. As a reader, I want a fully Arabic RTL interface with dark mode.
16. As a user, I want to follow keywords (with optional alerts) and mute keywords or
    sources.
17. As a fan, I want today's matches, live scores, tables, and pages per team and
    competition, and to follow teams, leagues or one match for live alerts.
18. As a reader, I want a short digest of the day's most important stories twice a
    day, filtered by the topics I choose.
19. As a user, I want to delete my account and all my data, in the app or on the web.

## Implementation decisions

- **Monorepo (pnpm 9 workspaces):** `apps/mobile` (Expo SDK 58 + expo-router +
  TypeScript, forced RTL) and `apps/server` (Node >= 22.5 + TypeScript + Hono +
  fast-xml-parser). One server process; every timer is in-process.
- **Storage:** under `DATA_DIR` (default `/data`).
  - Articles: SQLite `news.db` through the built-in `node:sqlite` (PR #65), 60-day
    retention that keeps saved and reacted rows (`ARTICLE_RETENTION_DAYS`, `0` turns it
    off). `NEWS_STORE=json` keeps the old `news.json`; tests default to JSON.
  - Everything else is JSON, loaded into memory and rewritten on change: `users.json`,
    `follows.json`, `saved.json`, `reactions.json`, `keywords.json`,
    `push-tokens.json`, `verify-tokens.json`, `team-follows.json`,
    `match-watches.json`, `digests.json`, `analytics.json`, `deletions.json`. No
    Supabase. See `docs/adr/0002`.
  - Secrets are files in `DATA_DIR/secrets` (FCM service account, Resend key, Command
    Code key, admin password hash, relay key, session secret), each path overridable by a `*_FILE`
    environment variable.
- **Article schema:** `id, title, summary, imageUrl, url, sourceId, sourceName,
  category, country, publishedAt, isBreaking`. API responses add `sourceColor`,
  `reactions` and `myReaction`.
- **Ingestion:** direct RSS + Google News RSS with a `site:` filter, server-side only.
  The ticker runs every 10 minutes; each source has its own interval (10, 30 or 60
  minutes) chosen from its measured volume. Duplicates are removed by URL. Feeds never
  block a request: `/api/feed` serves what is stored and refreshes in the background,
  one refresh at a time. See `docs/adr/0001` and `docs/SOURCES.md`.
- **Pictures:** after each refresh, imageless stories get the publisher page's
  `og:image` in the background (`imageEnrich.ts`); cards with no picture show the
  outlet's icon and colour (`sourceIcons.ts`).
- **Feed:** `GET /api/feed` interleaves sources so one high-volume outlet cannot fill
  the first page (`balance.ts`). `?grouped=1` collapses same-story clusters into one
  row («من N مصادر», `cluster.ts`, `groupedFeed.ts`).
- **Breaking detection:** an explicit label in the title (`عاجل |`, `عاجل:`, `عاجل..`,
  `- عاجل -`, 🔴/🚨, BREAKING) or a catastrophe with casualties and a stated toll of at
  least 3. Press releases, routine coverage, analysis and sport are excluded. Only
  sources marked `breaking: true` can flag (11 of 29). Before a push, an AI second
  opinion can veto a candidate that is not an event (`breakingAi.ts`; the rule stands
  if the model is unreachable). See `docs/adr/0005` and `categorize.ts`.
- **Authentication:** a custom token signed with HMAC-SHA256 on the session secret
  (`AUTH_SECRET`, or generated once into `DATA_DIR/secrets/auth-secret`) (30 days,
  `Authorization: Bearer`), passwords hashed with scrypt and a per-user salt. The app
  keeps the token in `expo-secure-store`. No Supabase, no OAuth. See `docs/adr/0002`.
- **Email verification:** a link sent through Resend (from `no-reply@nileorbit.com`).
  The token is 32 random bytes, stored only as a SHA-256 hash, single use, valid 24
  hours; resending has a 60-second cooldown and 5 per day. An unverified user can
  browse, but every account-bound endpoint returns **403 `EMAIL_NOT_VERIFIED`**. See
  `docs/adr/0006`.
- **Push:** FCM HTTP v1 straight from the server (no Expo push). The device registers
  its native FCM token; the server signs a JWT with the Firebase service account.
  Android channels: `breaking` (high importance), `news`, `digest` and `football`.
  News pushes only go out for articles first seen in this refresh and published
  within the last 90 minutes, never on the first refresh after boot, and one story is
  not pushed twice within 3 hours. See `docs/adr/0003` and `docs/PUSH-SETUP.md`.
- **Reader mode:** the server extracts the article with Mozilla Readability
  (`articleText.ts`, `reader.ts`, in a worker thread) and the app renders it natively.
  When that fails it falls back to the publisher page in the in-app WebView, with
  ads and trackers removed (`cleanPage.ts`, `adHosts.ts`). A bot-check page is never
  shown as the article. Read-aloud uses Android's own text-to-speech in Arabic.
- **Football:** Yallakora and FilGoal are scraped (their robots.txt allows it) and
  merged into one row per fixture (`mergeDay`, `clubAliases.ts`); ESPN is the fallback
  and the only source of an honest live clock. The poll runs every minute. Alerts go
  to followers of a team or league on real transitions only (kick-off, goal, full
  time), and "follow this match" sends every event (goals, cards, substitutions,
  half-time) read from the match pages. Crests are cached on our server, never
  hotlinked. Unknown competitions get `other:<name>` ids with a fixtures-only page.
- **Hosting:** a self-hosted Linux box behind a Cloudflare Tunnel at
  `news.nileorbit.com`, processes run by pm2. Publishers the host cannot reach are
  fetched through a Cloudflare Worker (`fetchRelay.ts`, `deploy/relay-worker.js`).
  Deploys are automatic from GitHub Actions (`deploy.yml`) on every push to `main`
  that touches the server, with rollback on a failed health check. See
  `deploy/phone/README.md`. The Docker + Caddy setup for Google Cloud remains as a
  fallback (`deploy/gcp/README.md`).
- **Android build:** GitHub Actions only (`build-android.yml`), APK for `arm64-v8a`,
  30 MB cap, published as a GitHub Release `apk-<n>`. **No local or EAS builds.** See
  `docs/adr/0004`.
- **Identity:** the name «رئيس التحرير», a sage/glass look (floating capsule tab bar),
  the Cairo font, and dark-mode tokens. The approved design preview wins over every
  other description; `docs/VISUAL-DIRECTION.md` is the original brief.

## API (as built)

Public: `GET /api/feed[?grouped=1]` · `/api/sources` · `/api/sources/:id/articles` ·
`/api/sources/:id/icon` · `/api/categories` · `/api/trending` · `/api/articles/:id` ·
`/api/articles/:id/reactions` · `/api/search?q=` · `GET /health`

Reader: `GET /api/articles/:id/reader` · `GET /api/articles/reader` ·
`GET /api/articles/clean` · `POST /api/articles/:id/warm`

Football: `GET /api/football/matches` · `/matches/:id` · `/live-status` ·
`/standings` · `/competitions` · `/competitions/:id` · `/teams/:name` ·
`/follow-catalog` · `/logo/:key`

Digest: `GET /api/digest` · `GET /api/digest/topics` (`PUT` with a session)

Analytics beacons: `POST /api/events/open` · `POST /api/events/share` ·
`GET /api/events/ping`

Auth: `POST /api/auth/register` · `POST /api/auth/login` · `GET /api/auth/me` ·
`POST /api/auth/logout` · `POST /api/auth/resend-verification` ·
`DELETE /api/auth/account` · `GET /verify?token=`

Signed in and verified: `GET /api/follows` · `PUT/DELETE /api/follows/:sourceId` ·
`GET /api/feed/following` · `GET /api/saved` · `GET/PUT/DELETE /api/saved/:articleId` ·
`PUT/DELETE /api/articles/:id/reaction` · `POST /api/keywords` ·
`DELETE /api/keywords/:keyword` · `PUT /api/keywords/:keyword/notify` ·
`POST/DELETE /api/mutes` · `GET /api/preferences` · `POST/DELETE /api/push/register` ·
`GET/PUT /api/push/preferences` · `GET/PUT /api/football/follows` ·
`DELETE /api/football/follows/:team` · `PUT /api/football/follows/:team/notify` ·
`GET/PUT /api/football/league-follows` (plus `DELETE` and `/notify` per competition) ·
`GET/PUT/DELETE /api/football/competition-order` ·
`GET/PUT /api/football/match-watches` · `DELETE /api/football/match-watches/:matchId`

Web pages: `GET /privacy[?lang=en]` · `GET /delete-account` +
`POST /api/delete-account` · `GET /robots.txt`

Admin (Basic auth, noindex): `/admin/stats[.csv]` · `/admin/reactions[.csv]` ·
`POST /api/digest/build`

## Testing decisions

- Tests check external behaviour, not internals.
- Server: vitest — RSS parsing and normalisation, breaking detection, feed balance,
  clustering, email verification, FCM push, auth, football merging, reader
  extraction and more. One integration test checks that `GET /api/feed` returns valid
  articles (full `Article` shape) from several sources:
  `apps/server/src/__tests__/feed.test.ts`.
- Mobile: real component tests with jest-expo + @testing-library/react-native for the
  feed card (`__tests__/FeedCard.test.tsx`) and the follow button and gate states
  (`__tests__/FollowButton.test.tsx`), plus node-script checks for behaviour that is not
  rendering (swipe, preload, notifications, keyboard, account screen, verification) in
  `apps/mobile/scripts/check-*.mjs`.
- Running: `pnpm --filter @news/mobile test` runs all checks plus jest;
  `pnpm --filter @news/server test` runs vitest.
- Style: TDD red-green-refactor at the seams (the parser and the feed endpoints).

## Out of scope

- Comments and social interaction (reactions are the only social feature).
- Ads and monetisation.
- Other countries as a primary market (Egypt first).
- Storing or archiving full articles.
- Store publishing (Play / TestFlight) for now: distribution is an APK on GitHub
  Releases.
- An iOS release (the code builds for iOS, but nothing is shipped).

## Daily digest (as built)

- **Timing:** 09:00 and 18:00 Cairo time, from inside the server (a one-minute ticker,
  once per slot). A restart does not rebuild a slot that already exists.
- **Steps:** pick ~30 stories (breaking first, then newest, at most 4 per source) →
  fetch each article's full text → group duplicates on the text (ADR 0008) → one model
  call per story group (not per user) → store the summary, topic and why it matters.
- **Model:** `z-ai/glm-5.3-flash` through Command Code, with `x-cmd-zdr: 1` on every
  request (`DIGEST_AI_MODEL`, `DIGEST_AI_BASE` override). Cost is roughly $0.54–1.08 a
  month and does not grow with users.
- **For the user:** `GET /api/digest` (filtered by their topics),
  `GET/PUT /api/digest/topics`, the «الخلاصة» screen with topic choice (sport off by
  default) and its own notification switch.
- **Failure:** if the model fails, the previous digest stays with its own time and the
  error is logged; an empty screen cannot happen. Without full text, a summary is
  labelled «ملخص من المقتطف» ("summary from the snippet").

## Privacy and data (as built)

- **Public page:** `GET /privacy` — an Arabic RTL privacy policy, with an English
  version at `/privacy?lang=en` and a language switch. The page **is indexable** (no
  noindex) because Google Play needs a public policy URL; `/admin/*` pages are not.
- **In the app:** a first-run privacy notice, shown once; a «سياسة الخصوصية» link in
  «حسابي» (signed in or out), under the «إنشاء الحساب» button on sign-up (the consent
  line) and on the delete-account confirmation. It opens in the in-app WebView
  (`/webview`). It is also linked from `/delete-account` and the footer of the
  verification email.
- **Full data inventory**, every row checked against the code:
  `docs/PRIVACY-DATA-MAP.md`. In short: no ads, no advertising id, no third-party
  analytics; analytics are server-side aggregates only (ADR 0007); the random install
  id is hashed with a salt that rotates daily and the raw id is never stored; deletion
  is immediate and removes all account data.
- **Contact:** privacy@nileorbit.com (named in the domain's DMARC record).

## Further notes

- Sources: `docs/SOURCES.md`. Glossary: `GLOSSARY.md`. Architecture decisions:
  `docs/adr/`. Push setup: `docs/PUSH-SETUP.md`. Production host:
  `deploy/phone/README.md`.
- The main seam between the layers is the server's REST API: the server and the app
  meet only through it.
