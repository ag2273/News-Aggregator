# AGENTS.md

## Agent skills

### Issue tracker

GitHub Issues on `ag2273/News-Aggregator` via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

single-context: `GLOSSARY.md` at the repo root + `docs/adr/` for architectural decisions. See `docs/agents/domain.md`.

### Skills

This project works with Matt Pocock's "Skills for Real Engineers" methodology. The skill files live in `.agents/skills/`; the orchestrator invokes them (grill-with-docs → to-spec → to-tickets → implement/tdd → code-review).

### Before you start

Read `docs/PROJECT-STATUS.md` (current snapshot and standing rules) and the open
GitHub issues.

### Rules for every change

- All repository text is English: docs, READMEs, code comments and PR text. The app
  UI is Arabic (RTL).
- The repository is public: never commit IP addresses, device details, secrets or
  keys.
- Merging to `main` deploys the server to production (`.github/workflows/deploy.yml`),
  and changes under `apps/mobile/**` start an APK build.
