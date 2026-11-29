# Project status — snapshot

Last updated: 2026-11-29. This file is the starting point for any new thread or
agent: read it before doing any work, then check the open GitHub issues.

## Standing rules (agreed with the owner)

1. **The approved design file wins.** Any UI work matches the approved preview
   exactly: colours, icons, spacing, everything. When they disagree, the file wins.
2. **No fabricated numbers.** If a source has no honest number, show no number at
   all. No number is better than a wrong one.
3. **No UI code before the owner approves the design.** Any new design is shown as a
   preview first.
4. **Every report and decision is logged on GitHub.** Issues are the official record.
5. **Verify a reported bug before logging it.** Confirm it really happens for the
   owner first (lesson from #38/#39, which were logged without a real report).
6. **All repository text is English**: docs, READMEs, code comments
   and PR text. The app UI stays Arabic, and the owner is answered in Arabic in chat.
7. **The repository is public.** Never commit IP addresses, device details, secrets,
   keys or other private details.

## Production (since 2026-11-29)

- The server moved from the Google Cloud e2-micro VM to a self-hosted box reached
  only through a Cloudflare Tunnel (`news.nileorbit.com`; SSH on `ssh.nileorbit.com`).
  Details: [`deploy/phone/README.md`](../deploy/phone/README.md).
- Auto-deploy on every push to `main` (PR #80): the runner tests and builds, the
  host installs the build and rolls back on its own if `/health` fails.
- Al Jazeera is blocked from the new host's network, so it is fetched through the
  Cloudflare Worker at `relay.nileorbit.com` (PR #79).
- The Google Cloud VM is stopped, not deleted, and kept as a fallback. The way back
  is in the phone README and [`deploy/gcp/README.md`](../deploy/gcp/README.md).

## Latest APK releases

- **apk-91** (2026-11-27) is the newest. Builds are published as GitHub Releases
  named `apk-<n>`; old releases are pruned by hand, so links to old builds die.

## Open issues (3, checked 2026-11-29)

- **#34 Screen-by-screen match with the approved design:** the remaining
  differences on the other screens.
- **#35 [later, accuracy] Al-Ahli Saudi's crest on Al Ahly Egypt's page:** a mapping
  error between two clubs with the same name. Deferred to the data phase by the
  owner's choice.
- **#72 Read-aloud stopped working (#56):** the fix shipped in PR #73 (Arabic voice
  by name, and a patched `expo-speech` that re-creates the engine). The issue stays
  open until the owner confirms it on the phone.

## Recently done (2026-11-24 to 2026-11-29)

- **Live match minute (#36):** ESPN's clock is the only honest one; the app shows the
  real minute and «استراحة» at half-time.
- **Reader mode (#51 to #61, #71):** articles read natively in the app, ads removed
  server-side, the in-app browser as fallback, never a bot-check page shown as the
  article.
- **Read-aloud (#56, #72/#73).**
- **Server stability and speed (#58, #63/#64, #65, #66):** the server never waits on
  the feeds, survives a publisher's broken stream, the grouped feed no longer
  freezes the process, and the article store moved to SQLite with 60-day retention.
- **Football:** one row per fixture across FilGoal and Yallakora (#45 to #49, #68),
  pages for every competition (#62), lazy match cards (#69), and "follow this match"
  alerts for every event (#75, fixes in #78).
- **Card pictures (#57, #67, #70):** the publisher's own picture on imageless cards,
  and the outlet's icon and colour on the rest.
- **Breaking alerts (#76/#77):** the push age gate went from 15 to 90 minutes,
  breaking sources poll every 10 minutes, an AI veto filters non-events, and the same
  story is not pushed twice within 3 hours.
- **Move to the new host (#79, #80, #81).**
- The device match cache (#59) was rolled back on the owner's request. Keep it rolled
  back unless the owner asks again.

## Team

- **Bolt**: implementation, GitHub Actions builds, source checks, APK releases.
- **Artist**: design and HTML previews.
- **Viz**: describing and analysing screenshots.
- **Maestro**: planning, routing and checking reports before they are delivered.
- Claude (Claude Code) threads also work on the repo through pull requests.

## Approved design files

Kept on the agents' shared server, not in this repo:

- `football-follow-redesign.html` — the main approved reference for every screen.
- `football-pitch-and-reorder-preview.html` — the tactical pitch and the reorder
  sheet (approved and shipped).

`docs/VISUAL-DIRECTION.md` is the original design brief and is superseded by these
files where they differ.

## First thing to do in a new thread

Read this file and open the open issues. The owner writes in Arabic. Confirm any new
bug report on the owner's device before logging it.
