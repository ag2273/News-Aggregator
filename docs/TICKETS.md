# TICKETS — the original tracer bullets, with dependencies

> **Historical.** These are the first four tickets the project was built from. All
> four are done. Work is now tracked in GitHub Issues; see
> [`PROJECT-STATUS.md`](PROJECT-STATUS.md). Where the build differs from what a ticket
> said, the note under it says so.

Each ticket is a vertical slice that works on its own and passes its acceptance check
before the next one starts. They are ordered by dependency.

## T1 — Server: the ingestion pipeline (tracer bullet)

**Depends on:** nothing.

**Work:** a Node + TypeScript backend that fetches RSS from 8 Egyptian-facing
sources (a mix of direct RSS and Google News RSS), maps them to one `Article`
schema, removes duplicates, stores them, and serves:

- `GET /api/feed` (latest news)
- `GET /api/sources`
- `GET /api/articles/:id`

**Starting sources:** Youm7 (direct RSS) + Al Jazeera, BBC Arabic, CNN Arabic,
Sky News Arabia, RT Arabic (direct RSS) + Al Arabiya, Al-Ahram, Al-Masry Al-Youm,
Masrawy (Google News RSS with `site:`).

**Exit:** `curl /api/feed` returns JSON with at least 10 articles from at least 5
sources.

> As built: storage was JSON files, not SQLite (ADR 0002). Articles moved to SQLite
> later (PR #65). The source list has grown to 29.

## T2 — Mobile: app shell and feed

**Depends on:** T1.

**Work:** Expo + expo-router + TypeScript, Arabic RTL. A main feed screen (list of
articles: image + title + source + time), pull-to-refresh, and opening an article
(WebView or a link to the original).

**Exit:** the app opens on a phone and shows the T1 feed.

> As built: articles now open in a native reader, with the WebView as fallback.

## T3 — Categories, trending and source page

**Depends on:** T1, T2.

**Work:** server: `GET /api/categories`, `GET /api/trending`,
`GET /api/sources/:id/articles`. Mobile: a categories tab or screen, a trending
screen, and a source page (its articles and details).

**Exit:** category filtering is correct, trending is ranked, and the source page
shows its articles.

## T4 — Accounts, follows and a personal feed

**Depends on:** T1, T2.

**Work:** authentication (Supabase Auth or a JWT alternative; Bolt decides and
justifies), users and follows tables, `POST /api/me/follows` and `GET /api/me/feed`
(personal feed from followed sources). Mobile: sign in / sign up, a follow button,
and a "my follows" screen.

**Exit:** a user can sign up and in, follow sources and see a personal feed.

> As built: custom HMAC session tokens, no Supabase (ADR 0002, `AUTH_DB_REC.md`). The
> routes are `PUT/DELETE /api/follows/:sourceId` and `GET /api/feed/following`.

## Implementation notes

- Start T1 (the tracer bullet) and finish it before T2.
- T3 and T4 can run in parallel after T2.
- Every ticket ends with the acceptance check written in the ticket itself.
- Code is written in English; the UI is Arabic RTL.
