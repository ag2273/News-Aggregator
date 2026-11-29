# T4 Auth/DB Recommendation

> **Historical.** This is the recommendation written for ticket T4. The decision that
> was actually made is ADR 0002: self-hosted HMAC session tokens with scrypt
> passwords and email/password sign-up with link verification (ADR 0006), no `jose`,
> no OTP. One premise below was wrong at the time: the server was not on SQLite, it
> stored everything in JSON files. Articles moved to SQLite later (PR #65); user data
> is still JSON.

## Recommendation: Self-hosted JWT (not Supabase)

**Reason:** This is an Egypt-focused app likely deployed on a local/self-managed server
(already running Node+SQLite). Adding Supabase introduces an external dependency,
a Postgres instance, and a paid tier once traffic grows. Self-hosted JWT with:

- `jose` or `jsonwebtoken` for HS256 token signing
- Phone-number OTP or email magic-link via SMTP (free)
- User table in the existing SQLite DB (or Postgres if scale demands it)

keeps the stack homogeneous, free, and fully self-contained.

**Use Supabase instead if:** the team wants managed auth, row-level security,
real-time subscriptions, or social logins out of the box — Supabase's free tier
covers early-stage comfortably and its client SDK reduces boilerplate significantly.
