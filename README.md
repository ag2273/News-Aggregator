# رئيس التحرير — Arabic News Aggregator (Egypt-first)

An Arabic mobile news aggregator in the spirit of "Nabd": news from 29 Arabic and
Egyptian outlets in one balanced feed, plus live football, a twice-daily AI digest,
an in-app reader and push alerts. The app UI is Arabic (RTL); code and docs are
English.

Monorepo with pnpm workspaces (use pnpm 9: `npx pnpm@9`; pnpm 10 rejects the
lockfile's `patchedDependencies`).

## Stack

- **apps/server** — one Node process (Node >= 22.5, Hono, fast-xml-parser,
  Readability + linkedom, undici). Everything runs in-process: feed refresh every
  10 minutes, football poll every minute, the digest at 09:00 and 18:00 Cairo time,
  and the reader in a worker thread. There is no Postgres, Redis or cron.
  - **Articles** live in SQLite (`DATA_DIR/news.db`, built-in `node:sqlite`) with a
    60-day retention that keeps saved and reacted rows (`ARTICLE_RETENTION_DAYS`).
    `NEWS_STORE=json` switches back to the old `news.json`.
  - **Accounts and per-user data** (users, follows, saved, reactions, keywords,
    push tokens, team/league follows, match watches, digest topics, analytics) are
    JSON files under `DATA_DIR`. See `docs/adr/0002`.
  - Push goes to FCM HTTP v1 directly (`docs/adr/0003`).
- **apps/mobile** — Expo SDK 58 + expo-router + TypeScript, forced RTL, Cairo font,
  light and dark themes.

## Quick start

```bash
npx pnpm@9 install

# Server (dev, hot TS)
npx pnpm@9 --filter @news/server dev        # http://localhost:3001

# Tests
npx pnpm@9 --filter @news/server test       # vitest
npx pnpm@9 --filter @news/mobile test       # node checks + jest component tests

curl http://localhost:3001/api/feed | python3 -m json.tool | head -40
```

## Production

- The server runs at `https://news.nileorbit.com` on a self-hosted Linux box behind a
  Cloudflare Tunnel (no open ports). See [`deploy/phone/README.md`](deploy/phone/README.md).
- Every push to `main` that touches the server runs `.github/workflows/deploy.yml`:
  tests and the build run on a GitHub runner, then the build is shipped over the
  tunnel and installed with automatic rollback if `/health` fails.
- Publishers the host cannot reach directly (currently Al Jazeera) are fetched
  through a Cloudflare Worker relay (`deploy/relay-worker.js`,
  `apps/server/src/fetchRelay.ts`).
- The old Google Cloud VM setup (Docker Compose + Caddy) is kept as a fallback:
  [`deploy/gcp/README.md`](deploy/gcp/README.md). The deploy workflow still publishes
  a Docker image to GHCR for that path.
- The Android APK is built only on GitHub Actions and published as a GitHub Release
  `apk-<n>` (`docs/adr/0004`).

## Features

- Balanced news feed, same-story grouping («من N مصادر»), categories, trending,
  Arabic search, source pages.
- Accounts with email verification, followed sources, saved articles, reactions,
  followed and muted keywords.
- Reader mode: the article rendered natively from the publisher page, with an
  ad-cleaned in-app browser as the fallback, and read-aloud with Android's voice.
- Football: fixtures, live scores and minute, standings, competition and team pages,
  team/league follows, and "follow this match" alerts for every event.
- Breaking-news, keyword, football and digest push notifications.
- Twice-daily AI digest of the most important stories.
- Server-side aggregate usage analytics and admin pages (`/admin/stats`,
  `/admin/reactions`), a public privacy page (`/privacy`) and account deletion
  (`/delete-account`).

## Docs

| File | What it covers |
|---|---|
| [`docs/PROJECT-STATUS.md`](docs/PROJECT-STATUS.md) | Current snapshot and standing rules. Start here. |
| [`docs/SPEC.md`](docs/SPEC.md) | Product spec, implementation decisions and the full API |
| [`docs/SOURCES.md`](docs/SOURCES.md) | The live source list and the original source survey |
| [`docs/PUSH-SETUP.md`](docs/PUSH-SETUP.md) | Firebase files and push rules |
| [`docs/PRIVACY-DATA-MAP.md`](docs/PRIVACY-DATA-MAP.md) | Every piece of data the app keeps, verified in code |
| [`docs/adr/`](docs/adr/) | Architecture decisions |
| [`GLOSSARY.md`](GLOSSARY.md) | Shared vocabulary (Arabic term ↔ code name) |
| [`deploy/phone/README.md`](deploy/phone/README.md) | Production host and deploys |
