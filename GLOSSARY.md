# GLOSSARY — shared project vocabulary

Each row gives the Arabic term the app shows, the name used in code, and a short
definition. Code, data and docs use English; the UI is Arabic.

## News

| Arabic term | Code identifier | Definition |
|---|---|---|
| مصدر | `Source` | An outlet we take news from (الجزيرة، اليوم السابع، العربية...). Defined in `apps/server/src/types.ts`. |
| خبر / مقال | `Article` | One normalised news item after ingestion: title + summary + image + link + time + source. |
| فييد | `Feed` | A stream of articles: the main feed, the personal feed, or one source or category. |
| تصنيف | `Category` | `egypt`, `economy`, `sports`, `health`, `tech`, `misc` (`categorize.ts`). Breaking is a flag, not a category. |
| دولة | `Country` | Egypt, Saudi Arabia... Sets the default sources and order. |
| الأكثر تداولًا | `Trending` | Recent articles (48 h) ranked by recency plus a light reaction boost (`trending.ts`). |
| عاجل | `Breaking` | A fresh, important story: the `isBreaking` flag on an `Article` (ADR 0005). |
| من N مصادر | cluster / grouped feed | Several outlets' reports of one story shown as one card (`cluster.ts`, `groupedFeed.ts`). |
| مقتطف | `summary` | A short snippet of the article from RSS, never the full article. |
| مصدر مباشر | direct RSS | An XML feed the outlet publishes itself. |
| جوجل نيوز | Google News RSS | A `site:domain` search feed for any outlet without a usable direct RSS. |
| توازن الفييد | `balance.ts` | Interleaving sources so one high-volume outlet cannot fill the page. |
| وضع القراءة | reader mode | The article body extracted on the server and rendered natively (`reader.ts`). |
| الخلاصة | digest | The twice-daily AI summary of the most important stories (`digest*.ts`). |

## Accounts and personalisation

| Arabic term | Code identifier | Definition |
|---|---|---|
| مستخدم | `User` | An account that stores preferences and follows. |
| متابعة | `Follow` | A user ↔ source relation. |
| كلمة متابَعة / كتم | keyword follow / mute | Keywords a user follows (optionally with push) or hides, and muted sources (`keywords.ts`). |
| تفاعل | reaction | One of five emoji reactions, one per user per article (`reactions.ts`). |
| توثيق البريد | `emailVerified` | The user proved they own the email via a link; unverified users can only browse. |
| بوابة التوثيق | `EMAIL_NOT_VERIFIED` | The 403 code the server returns from any account-bound endpoint before verification. |

## Football

| Arabic term | Code identifier | Definition |
|---|---|---|
| المباريات | matches / day rows | One day's fixtures, merged from Yallakora and FilGoal, with ESPN as fallback and live clock (`football*.ts`, `mergeDay`). |
| بطولة | competition | A league or cup; ids and names are settled in `settleCompetition`. |
| متابعة فريق / دوري | team follow / league follow | A user follows a club or competition, optionally with notifications. |
| تابع المباراة | match watch | Follow one match and get a push for every event in it (`matchWatch.ts`). |

## Push

| Arabic term | Code identifier | Definition |
|---|---|---|
| توكن إشعارات | `push-tokens.json` | The device's native FCM token plus its push preferences (breaking only / all news). |
| خدمة الإشعارات | FCM | Firebase Cloud Messaging. We call it directly; there is no Expo push. |
| قناة إشعار | `channel_id` | Android channels: `breaking` (high importance), `news`, `digest` and `football`. |

## Golden rule

We show **title + snippet + image + link to the source** in the feed. We never store
or republish full articles (legal and terms of service). Full text is fetched on demand
for the reader and the digest only, and is not kept as an archive. All ingestion is
free, through RSS and Google News RSS.
