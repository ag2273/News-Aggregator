# Privacy data map — «رئيس التحرير» (nileorbit.com)

Every row below was verified against the code on 2026-11-21, not copied from a
template, and re-checked on 2026-11-29 after the server moved hosts. File references are what the claim rests on. The public page built from
this inventory is `apps/server/src/privacy.ts`, served at `/privacy`.

## What exists

| Data | Purpose | Store / third party | Retention | Verified in |
|---|---|---|---|---|
| Email, name, scrypt password hash, `emailVerified`, `verifiedAt`, `createdAt` | Account, sign-in, email verification | Our server: `DATA_DIR/users.json` | Until account deletion | `apps/server/src/users.ts` |
| Session JWT (signed, 30-day expiry) | Staying signed in | Device SecureStore (`news_aggregator_auth_token`); server only verifies | 30 days from issue | `apps/server/src/auth.ts`, `apps/mobile/lib/auth.ts` |
| Followed sources | Personalised feed | `DATA_DIR/follows.json` | Until unfollow / deletion | `apps/server/src/follows.ts` |
| Saved articles | The «المحفوظات» (saved) screen | `DATA_DIR/saved.json` | Until unsaved / deletion | `apps/server/src/saved.ts` |
| Reactions (5 types) + `updatedAt` | Reactions on cards and in the reader | `DATA_DIR/reactions.json` | Until removed / deletion | `apps/server/src/reactions.ts` |
| Followed keywords, muted keywords, muted sources, per-keyword notify | Feed tuning, keyword pushes | `DATA_DIR/keywords.json` | Until removed / deletion | `apps/server/src/keywords.ts` |
| Followed teams and leagues (with notify flags), personal competition order | Football screens and alerts | `DATA_DIR/team-follows.json` (same file as the cached fixtures) | Until removed / deletion | `apps/server/src/footballStore.ts` |
| Followed matches | "Follow this match" alerts | `DATA_DIR/match-watches.json` | Until the match ends or is unfollowed / deletion | `apps/server/src/matchWatch.ts` |
| FCM device token + push mode (`urgent` / `all`) | Notifications | `DATA_DIR/push-tokens.json` + Google FCM | Until unregister / deletion | `apps/server/src/push.ts` |
| Crash data, device/OS info | Fixing crashes | Google Firebase Crashlytics | Per Firebase project settings | `apps/mobile/lib/crash.ts` (Crashlytics only; no analytics, no ad id) |
| Email address + verification message | Verification link | Resend → recipient | Resend's own handling | `apps/server/src/verify.ts` |
| Random install id (`X-Install-Id`) | Daily active devices | Hashed with a **daily salt**; the raw id is never stored | Hash list kept for today + yesterday, then counts only; buckets pruned at 90 days | `apps/server/src/analytics.ts`, `apps/mobile/lib/analytics.ts` |
| Aggregate usage counts: opens, shares, source page views, search query text, saves, follows, mutes, sign-ups | Understanding real usage | `DATA_DIR/analytics.json` | 90 days | `apps/server/src/analytics.ts` |
| Connection metadata: client IP, time, path | Delivering and protecting the site | Cloudflare (the tunnel and edge in front of the server) | Per Cloudflare's own handling | `deploy/phone/README.md` |
| Server logs | Running and diagnosing the server | pm2 log files on the host. Events and errors only: no IP addresses; emails appear only masked (`maskEmail`) in verification events | Until rotated or cleared by hand on the host | `deploy/phone/README.md` |
| Rate-limit state: client IP → request timestamps | Throttling beacons and admin logins | **In memory only**, never written to disk | Until the process restarts | `apps/server/src/analytics.ts` (`beaconHits`), `apps/server/src/adminReactions.ts` (`failures`) |
| Account-deletion attempts: `ip:<addr>` or `user:<id>` → attempt times and outcome | Rate-limiting the public deletion form (5 an hour) | `DATA_DIR/deletions.json` | Entries older than an hour are dropped when that key is used again | `apps/server/src/account.ts` |
| **Article text sent to the AI service** (public news only; never account data) | Building the twice-daily digest; filtering breaking alerts | Command Code `api.commandcode.ai`, `x-cmd-zdr: 1` on every call; fallback Google Gemini `generativelanguage.googleapis.com` (no retention header) when Command Code has no key or fails | Not stored as text; used during the call only | `apps/server/src/digestAi.ts`, `apps/server/src/breakingAi.ts`, `apps/server/src/aiProviders.ts` |
| Digest topics per reader | Filtering the digest | `DATA_DIR/digests.json` | Until changed or account deletion | `apps/server/src/digestStore.ts` |
| Article content: titles, summaries, images, links | Displaying news | `DATA_DIR/news.db` (SQLite; public RSS only; full articles are not stored) | 60 days, except rows someone saved or reacted to (`ARTICLE_RETENTION_DAYS`) | `apps/server/src/db.ts`, `apps/server/src/index.ts` |

## Digest (twice daily)

The digest adds one third party and one store:

- **Command Code** builds it. What leaves: the public article text and nothing
  else — no email, user id, install id or IP is ever in the request, and the
  prompt carries no identity. `x-cmd-zdr: 1` asks for zero data retention and no
  training on every call (verified working on the chosen model).
- The **only** personal data the digest stores is the reader's topic choice, in
  `DATA_DIR/digests.json`. The digests themselves are public article summaries.
- Push: a new `digest` FCM channel with its own on-by-default switch, separate
  from the breaking-news modes.

## What is deliberately absent

- No Firebase Analytics, no ad SDK, no Advertising ID, no third-party analytics.
- No email or user id appears on the admin stats page, its CSV, or the analytics
  store (asserted by tests in `apps/server/src/__tests__/analytics.test.ts`).
- Search query text is stored as a plain counter with no caller attached.
- The install id is never joined to an account.

## Infrastructure facts

- **Server (since 2026-11-29)**: a self-hosted Linux box in Egypt, reached only through
  a Cloudflare Tunnel; Cloudflare terminates TLS. The Hono server listens on port
  3001 on the host and is not exposed directly. See `deploy/phone/README.md`.
- **Relay**: requests to Al Jazeera go through a Cloudflare Worker
  (`relay.nileorbit.com`). Only the public publisher URL passes through it, never
  user data.
- **Before 2026-11-29**: Google Cloud `e2-micro`, zone `us-central1-c` (United
  States), Caddy terminating TLS. That VM is stopped and kept as a fallback.
- **Mail**: Cloudflare email routing (`route1/2/3.mx.cloudflare.net`); DMARC
  record at `_dmarc.nileorbit.com` references `privacy@nileorbit.com`.
- **Publisher shown**: «رئيس التحرير — nileorbit.com». No company/legal entity
  is asserted, because the repository does not name one.
  **TODO-OWNER-NAME** — if a registered entity must be named for Play, it has to
  come from the owner; nothing here invents one.

## Open items for the owner

1. **Confirm `privacy@nileorbit.com` actually receives mail.** The DMARC record
   references it and Cloudflare routing exists, but a mailbox rule that forwards
   it somewhere is the owner's to verify. The page publishes this address.

Done since the first inventory: an in-app first-run privacy notice (2026-11-24), a
10 MB x 3 cap on the Docker logs (2026-11-24, relevant to the Docker fallback only),
and the public page updated for the new host (2026-11-29): it says the server is hosted
in Egypt, names Cloudflare as the service the connection passes through, and no longer
promises the Docker log cap.
