import crypto from 'node:crypto';
import { serve } from '@hono/node-server';
import { installPublisherErrorGuard } from './netGuard.js';
import { installFetchRelay } from './fetchRelay.js';
import { singleFlight, shouldRefresh } from './serveFast.js';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  refreshAll,
  getArticles,
  getBalancedFeed,
  getFeedArticles,
  withReactions,
  getArticleById,
  getSources,
  getCategories,
  getTrending,
  getArticlesBySource,
  getArticlesByFollowedSources,
  getSourceMeta,
} from './ingest.js';
import {
  findUserByEmail,
  findUserById,
  createUser,
  markUserVerified,
  normalizeEmail,
  toSafeUser,
  type StoredUser,
} from './users.js';
import {
  consumeToken,
  loadResendKey,
  maskEmail,
  peekToken,
  resendAllowance,
  sendVerificationForUser,
  sentTimes,
  VERIFY_ERRORS,
} from './verify.js';
import {
  getFollowedSources,
  followSource,
  unfollowSource,
} from './follows.js';
import {
  allSavedArticleIds,
  getSavedArticleIds,
  isArticleSaved,
  saveArticle,
  unsaveArticle,
} from './saved.js';
import { searchArticles, warmSearch } from './search.js';
import { resetRelatedNewsIndex, warmRelatedNews } from './matchNews.js';
import { groupedFeedPageCached, rebuildGroupedIndex } from './groupedFeed.js';
import {
  ADMIN_USERNAME,
  aggregateReactions,
  adminRateState,
  formatCairo,
  isPeriod,
  loadAdminHash,
  parseBasicAuth,
  recordAdminFailure,
  renderAdminCsv,
  renderAdminPage,
  verifyAdminPassword,
  _resetAdminRateLimit,
} from './adminReactions.js';
import {
  getPreferences,
  addKeyword,
  removeKeyword,
  setKeywordNotify,
  muteKeyword,
  unmuteKeyword,
  muteSource,
  unmuteSource,
  isMuted,
  MAX_FOLLOWED_KEYWORDS,
  MAX_MUTED_KEYWORDS,
} from './keywords.js';
import {
  isValidReaction,
  setReaction,
  removeReaction,
  countsFor,
  myReaction,
  checkReactionRate,
  recordReaction,
  REACTION_TYPES,
  REACTION_EMOJI,
  getAllReactions,
} from './reactions.js';
import {
  deleteAccount,
  checkDeleteRateLimit,
  recordDeleteAttempt,
} from './account.js';
import {
  registerPushToken,
  updatePushPrefs,
  unregisterPushToken,
  getPushPrefs,
  isValidMode,
  isLegacyExpoToken,
  loadServiceAccount,
  type PushMode,
} from './push.js';
import type { Article } from './types.js';
import {
  recordDevice,
  recordOpen,
  recordShare,
  recordSourceView,
  recordEvent,
  recordQuery,
  recordSignup,
  beaconRateState,
  recordBeaconHit,
  getAnalytics,
} from './analytics.js';
import {
  aggregateStats,
  reactionRowsFromStore,
  renderStatsPage,
  renderStatsCsv,
} from './adminStats.js';
import { userCounts } from './users.js';
import { flushDb, whenMigrated, getAllArticles, getAllArticlesReadonly, getStoreVersion, pruneArticles, setArticleImages } from './db.js';
import { enrichImages, setImageSaver } from './imageEnrich.js';
setImageSaver(setArticleImages);
import { flushAllWrites } from './coalescedWrite.js';
import { readerArticle } from './readerService.js';
import { startReaderWorker } from './readerPool.js';
import { cleanPage } from './cleanPageService.js';
import {
  competitionOf,
  enrichLiveClocks,
  loadDay,
  loadMatchDetail,
  loadStandings,
  relatedNews,
  todayCairo,
} from './footballService.js';
import { COMPETITIONS, OTHER_COMPETITION_PREFIX, hasLiveForReader } from './football.js';
import {
  clearCompetitionOrder,
  followLeague,
  followTeam,
  getCachedStandings,
  getCompetitionOrder,
  getDayForMatchDetail,
  getLeagueFollows,
  getTeamFollows,
  setCompetitionOrder,
  setLeagueNotify,
  setTeamNotify,
  unfollowLeague,
  unfollowTeam,
} from './footballStore.js';
import { pollFootball } from './footballPush.js';
import { getMatchWatches, pollMatchWatches, unwatchMatch, watchMatch } from './matchWatch.js';
import {
  ageFrom,
  assignmentsFor,
  loadCommentatorProfile,
  recordAssignment,
  scanCommentatorAssignments,
  SCAN_INTERVAL_MS,
  type Assignment,
} from './commentators.js';
import { crestCacheStats, getCrest, registerLogoSource } from './crests.js';
import { getSourceIcon } from './sourceIcons.js';
import { buildTeamPage } from './teamPage.js';
import { competitionOrderFor, normaliseCompetitionOrder } from './competitionOrder.js';
import { buildFollowCatalog } from './followCatalog.js';
import { buildCompetitionPage } from './competitionPage.js';
import { privacyCopy, privacyLang, renderPrivacyPage } from './privacy.js';
import {
  DIGEST_SLOTS,
  DIGEST_ITEMS,
  DEFAULT_TOPICS,
  digestForTopics,
  digestForSlot,
  latestDigest,
  setTopics,
  topicsFor,
  type DigestSlot,
} from './digestStore.js';
import { TOPIC_IDS, type TopicId } from './digestAi.js';
import { startDigestScheduler, tick as digestTick, state as digestState } from './digestScheduler.js';
import {
  hashPassword,
  verifyPassword,
  createToken,
  extractUserId,
  isValidEmail,
  isValidPassword,
  authMiddleware,
} from './auth.js';

export { authMiddleware };

export const app = new Hono();

/** Error code the app matches on to show the verification banner. */
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

/**
 * Gate for account-bound routes: the caller must be signed in AND have proven
 * the email address. Browsing stays public; anything that writes to an account
 * requires verification. Returns a 403 response to send, or null when allowed.
 */
function requireVerified(c: {
  req: { header: (name: string) => string | undefined };
  json: (body: unknown, status: 401 | 403) => Response;
}): Response | null {
  const userId = extractUserId(c.req.header('Authorization'));
  const user = userId ? findUserById(userId) : null;

  // A valid signature for an account that no longer exists (deleted account) must
  // be rejected here. The route's own check only tests whether the token parsed,
  // so returning null for "no such user" let a deleted account keep reading
  // gated endpoints until its 30-day token expired.
  if (!user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }
  if (user.emailVerified) return null;
  return c.json(
    {
      error: 'Email verification required',
      code: EMAIL_NOT_VERIFIED,
      emailVerified: false,
    },
    403,
  );
}

app.use('*', cors());

// Push needs the Firebase service-account key. Log the outcome once at boot
// (never the key itself); a missing key disables push but never crashes.
const pushAccount = loadServiceAccount();
if (pushAccount) {
  console.log(`[push] FCM credentials loaded (project ${pushAccount.project_id})`);
}

// Email verification needs the Resend key. Warn once at boot; never crash.
if (loadResendKey()) {
  console.log('[email] Resend API key loaded — verification emails enabled');
}

// A publisher that closes an HTTP/2 stream mid-page must not take the process down
// (#58): measured, one broken stream was an uncaught exception, the container
// restarted, and the loop repeated until the app could not load news at all.
installPublisherErrorGuard();
// Publishers blocked on this host's network go through a Worker (fetchRelay.ts).
installFetchRelay();

/**
 * The one place a feed refresh may start (#58).
 *
 * Every caller goes through this, so a request and the timer can never run two
 * sweeps of 29 feeds at once. On production hardware a sweep also costs ~4.3s of
 * BLOCKING CPU re-serialising the 20MB store, which is why this is not called on a
 * per-request basis any more.
 */
const refreshState: { running: Promise<void> | null } = { running: null };
let lastRefreshAt = 0;

export function startRefresh(): { joined: boolean } {
  const { joined } = singleFlight(
    async () => {
      try {
        await refreshAll();
      } finally {
        lastRefreshAt = Date.now();
      }
      await maintainStoreAfterRefresh();
      // Pictures for imageless cards (#57): bounded, and never awaited by a route.
      if (process.env['NODE_ENV'] !== 'test') {
        void enrichImages(getAllArticlesReadonly()).catch((err) =>
          console.error('[images] pass failed:', err),
        );
      }
    },
    refreshState,
  );
  return { joined };
}

/**
 * How long a story stays in the store. Saved and reacted articles are always kept.
 * `ARTICLE_RETENTION_DAYS=0` turns the prune off.
 */
const RETENTION_DAYS = Number(process.env['ARTICLE_RETENTION_DAYS'] ?? 60);

/**
 * Work that follows a refresh, off the request path:
 *
 *   1. drop rows past the retention window, so the store stops growing forever;
 *   2. rebuild the grouped feed's clusters now (~0.35s on 21k rows), instead of
 *      making the first reader after each refresh wait for it;
 *   3. pre-normalise text for search and a match's news in small slices.
 */
let migrationSeen = false;

async function maintainStoreAfterRefresh(): Promise<void> {
  if (process.env['NODE_ENV'] === 'test') return;
  try {
    // The boot migration replaces the rows it fixes with new objects; the word
    // index still holds the old ones, so start it over once.
    if (!migrationSeen) {
      migrationSeen = true;
      if (await whenMigrated()) resetRelatedNewsIndex();
    }
    if (RETENTION_DAYS > 0) {
      const keep = allSavedArticleIds();
      for (const id of Object.keys(getAllReactions())) keep.add(id);
      const removed = pruneArticles(Date.now() - RETENTION_DAYS * 86_400_000, keep);
      if (removed) {
        console.log(`[db] retention: dropped ${removed} row(s) older than ${RETENTION_DAYS} days`);
        resetRelatedNewsIndex();
      }
    }
    await rebuildGroupedIndex(getStoreVersion(), getFeedArticles);
    const rows = getAllArticlesReadonly();
    await warmSearch(rows);
    await warmRelatedNews(rows);
  } catch (err) {
    console.error('[db] post-refresh maintenance failed:', err);
  }
}

/** Kick a refresh only when the stored data is past its window and none is running. */
function refreshInBackgroundIfDue(intervalMs: number): void {
  if (!shouldRefresh({ now: Date.now(), lastRefreshAt, intervalMs, running: refreshState.running !== null })) {
    return;
  }
  startRefresh();
}

// Trigger a refresh on startup, then every 10 minutes.
//
// NOT in a test process: importing this module for its routes would otherwise
// fetch all 29 live feeds and keep timers running, which made the suite hang
// intermittently once the corpus grew.
if (process.env['NODE_ENV'] !== 'test') {
  startRefresh();
  setInterval(() => startRefresh(), 10 * 60 * 1000);
  // Football scores: polled separately from the news feeds, because a score has its
  // own cadence and its own (much smaller) budget on the source.
  //
  // The cadence is sized against the measured numbers, not guessed: the two sources
  // agreed on a goal within 21s-491s (median 55s). A 5-minute poll plus a 5-minute
  // cache could put a goal on screen up to ten minutes late, which would make that
  // measurement meaningless. One minute, with a cache TTL that follows it, keeps the
  // worst case close to the source's own delay.
  // The match follow runs right after the day poll, so it reads the day the poll
  // just loaded instead of fetching it again.
  const footballTick = async (): Promise<void> => {
    await pollFootball().catch((err) => console.error('[football] poll failed:', err));
    await pollMatchWatches().catch((err) => console.error('[watch] poll failed:', err));
  };
  footballTick().catch((err) => console.error('[football] first poll failed:', err));
  // One poll at a time: a slow source or a slow notification round must not let the
  // next tick start a second poll on top of it.
  const pollState: { running: Promise<unknown> | null } = { running: null };
  setInterval(() => {
    singleFlight(() => footballTick(), pollState).promise.catch((err) =>
      console.error('[football] poll failed:', err),
    );
  }, 60 * 1000);
  // Commentator index: today's and tomorrow's match pages, a few times a day.
  // FilGoal names commentators on match day, so a slow cadence is enough.
  const scanState: { running: Promise<unknown> | null } = { running: null };
  const commentatorScan = (): void => {
    singleFlight(
      () =>
        scanCommentatorAssignments({ loadDayFn: (d) => loadDay(d), todayFn: (ms) => todayCairo(ms) }).then((r) =>
          console.log(`[commentators] scan read ${r.checked} pages, ${r.found} with a commentator`),
        ),
      scanState,
    ).promise.catch((err) => console.error('[commentators] scan failed:', err));
  };
  setTimeout(commentatorScan, 2 * 60 * 1000).unref?.();
  setInterval(commentatorScan, SCAN_INTERVAL_MS);
}
// Twice-daily digest at 09:00 and 18:00 Cairo. Idempotent per slot, so a restart
// never double-builds, and a failure keeps the previous digest.
if (process.env['NODE_ENV'] !== 'test') {
  startDigestScheduler();
  startReaderWorker();
}

// --- Auth routes ---

app.post('/api/auth/register', async (c) => {
  let body: { email?: unknown; password?: unknown; name?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid json body' }, 400);
  }

  const { email, password, name } = body;
  if (!isValidEmail(email)) {
    return c.json({ error: 'invalid email address' }, 400);
  }
  if (!isValidPassword(password)) {
    return c.json({ error: 'password must be at least 8 characters' }, 400);
  }

  const normalizedEmail = normalizeEmail(email);
  const existing = findUserByEmail(normalizedEmail);
  if (existing) {
    return c.json({ error: 'email already registered' }, 409);
  }

  const passwordHash = await hashPassword(password);
  const user: StoredUser = {
    id: crypto.randomUUID(),
    email: normalizedEmail,
    passwordHash,
    name: typeof name === 'string' && name.trim() ? name.trim() : undefined,
    createdAt: Date.now(),
    emailVerified: false,
  };

  createUser(user);
  // Aggregate only: no id, email or IP is recorded for this.
  recordSignup(user.createdAt);

  // Send the link without making the user wait: sign-up returns a session even
  // if the mail cannot be sent (the app can resend).
  try {
    await sendVerificationForUser(user);
  } catch (err) {
    console.error('[email] verification send failed at sign-up:', err);
  }

  const token = createToken(user.id);
  return c.json({ data: { token, user: toSafeUser(user) } });
});

/**
 * GET /verify?token=... — the link in the email.
 * Renders a small RTL Arabic page; no JS, works in any browser.
 */
app.get('/verify', (c) => {
  const raw = (c.req.query('token') ?? '').trim();
  const outcome = raw ? consumeToken(raw) : ({ status: 'invalid' } as const);

  if (outcome.status === 'verified') {
    const user = findUserById(outcome.userId);
    if (user) markUserVerified(user.id);
  }

  const success = outcome.status === 'verified';
  const message = success
    ? 'تم توثيق بريدك ✅ ارجع للتطبيق'
    : outcome.status === 'expired'
      ? VERIFY_ERRORS.expired
      : outcome.status === 'used'
        ? VERIFY_ERRORS.used
        : VERIFY_ERRORS.invalid;
  const hint = success
    ? 'يمكنك الآن استخدام كل مميزات حسابك.'
    : 'افتح التطبيق واضغط «إعادة إرسال الرابط» للحصول على رابط جديد.';

  const accent = success ? '#10B981' : '#EF4444';
  const title = success ? 'تم التوثيق' : 'تعذّر التوثيق';

  return c.html(`<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} — رئيس التحرير</title>
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B1511;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;direction:rtl;text-align:center;padding:24px;">
    <div style="max-width:420px;background:#182721;border-radius:20px;padding:32px 24px;">
      <div style="width:64px;height:64px;margin:0 auto 20px;border-radius:32px;background:${accent};display:flex;align-items:center;justify-content:center;font-size:32px;line-height:64px;color:#FFFFFF;">
        ${success ? '✓' : '!'}
      </div>
      <h1 style="margin:0 0 12px;font-size:20px;color:#F8FAFC;">${message}</h1>
      <p style="margin:0;font-size:14px;line-height:24px;color:#94A3B8;">${hint}</p>
      <p style="margin:24px 0 0;font-size:13px;color:#34D399;font-weight:700;">رئيس التحرير</p>
    </div>
  </body>
</html>`, success ? 200 : 400);
});

/**
 * POST /api/auth/resend-verification — Bearer.
 * 60s cooldown, max 5 per rolling day; already-verified is a 200 no-op.
 */
app.post('/api/auth/resend-verification', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const user = findUserById(userId);
  if (!user) return c.json({ error: 'Unauthorized' }, 401);

  if (user.emailVerified) {
    return c.json({ data: { ok: true, alreadyVerified: true } });
  }

  const allowance = resendAllowance(sentTimes(user.id));
  if (!allowance.allowed) {
    return c.json(
      {
        error: 'too many requests',
        code: 'RESEND_RATE_LIMITED',
        retryAfterSeconds: Math.ceil(allowance.retryAfterMs / 1000),
        remainingToday: allowance.remainingToday,
      },
      429,
    );
  }

  const result = await sendVerificationForUser(user);
  return c.json({
    data: {
      ok: true,
      sent: result.ok,
      // Not the token: it only ever travels by email.
      message: result.ok ? 'sent' : 'send-failed',
      remainingToday: resendAllowance(sentTimes(user.id)).remainingToday,
    },
  });
});

app.post('/api/auth/login', async (c) => {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid credentials' }, 401);
  }

  const { email, password } = body;
  if (typeof email !== 'string' || typeof password !== 'string') {
    return c.json({ error: 'invalid credentials' }, 401);
  }

  const user = findUserByEmail(email);
  if (!user) {
    return c.json({ error: 'invalid credentials' }, 401);
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    return c.json({ error: 'invalid credentials' }, 401);
  }

  const token = createToken(user.id);
  return c.json({ data: { token, user: toSafeUser(user) } });
});

/**
 * DELETE /api/auth/account — in-app account deletion.
 * Requires the current password: a stolen session alone must not be able to
 * destroy the account. Removes every record for the user; sessions die with the
 * account because every route looks the user up by id.
 */
app.delete('/api/auth/account', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);

  const user = findUserById(userId);
  if (!user) return c.json({ error: 'Unauthorized' }, 401);

  let body: { password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.password !== 'string' || !body.password) {
    return c.json({ error: 'password is required' }, 400);
  }
  if (!(await verifyPassword(body.password, user.passwordHash))) {
    return c.json({ error: 'incorrect password' }, 401);
  }

  const report = deleteAccount(userId);
  if (!report) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { deleted: true } });
});

/**
 * POST /api/delete-account — the public web form, for people without the app.
 * Same password proof; rate-limited per IP because it is unauthenticated.
 */
app.post('/api/delete-account', async (c) => {
  const ip =
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ||
    c.req.header('x-real-ip') ||
    'unknown';

  const limit = checkDeleteRateLimit(`ip:${ip}`);
  if (!limit.allowed) {
    const retry = Math.ceil(limit.retryAfterMs / 1000);
    return c.json(
      { error: 'too many requests', retryAfterSeconds: retry },
      429,
    );
  }

  let body: { email?: unknown; password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    recordDeleteAttempt(`ip:${ip}`, false);
    return c.json({ error: 'invalid JSON body' }, 400);
  }

  const email = typeof body.email === 'string' ? normalizeEmail(body.email) : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) {
    recordDeleteAttempt(`ip:${ip}`, false);
    return c.json({ error: 'email and password are required' }, 400);
  }

  const user = findUserByEmail(email);
  // Same answer for unknown address and wrong password, so the form cannot be
  // used to discover which addresses have accounts.
  const valid = user ? await verifyPassword(password, user.passwordHash) : false;
  if (!user || !valid) {
    recordDeleteAttempt(`ip:${ip}`, false);
    return c.json({ error: 'incorrect email or password' }, 401);
  }

  deleteAccount(user.id);
  recordDeleteAttempt(`ip:${ip}`, true);
  return c.json({ data: { deleted: true } });
});

/** GET /delete-account — the public Arabic page explaining how to delete. */
app.get('/delete-account', (c) => {
  return c.html(`<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>حذف الحساب — رئيس التحرير</title>
    <style>
      body{margin:0;min-height:100vh;background:#0B1511;color:#F8FAFC;font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;direction:rtl;text-align:right;padding:24px}
      .wrap{max-width:520px;margin:0 auto;background:#182721;border-radius:20px;padding:28px}
      h1{font-size:22px;margin:0 0 8px}
      h2{font-size:16px;margin:24px 0 8px;color:#34D399}
      p,li{font-size:14px;line-height:26px;color:#CBD5E1}
      ul{padding-inline-start:20px}
      label{display:block;font-size:13px;margin:12px 0 6px;color:#94A3B8}
      input{width:100%;box-sizing:border-box;height:44px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:#12221B;color:#F8FAFC;padding:0 12px;font-size:14px}
      button{width:100%;height:46px;margin-top:18px;border:0;border-radius:12px;background:#EF4444;color:#fff;font-size:15px;font-weight:700}
      .note{font-size:12px;color:#94A3B8;margin-top:14px}
      .ok{background:#14301F;color:#6EE7B7;padding:12px;border-radius:12px;margin-top:16px;font-size:13px}
      .err{background:#3B1215;color:#F87171;padding:12px;border-radius:12px;margin-top:16px;font-size:13px}
    </style>
  </head>
  <body>
    <div class="wrap">
      <h1>حذف الحساب</h1>
      <p>تحذف حسابك في تطبيق «رئيس التحرير» نهائيًا. الحذف لا رجعة فيه.</p>

      <h2>من داخل التطبيق</h2>
      <p>افتح التطبيق ← «حسابي» ← «حذف الحساب» ← أدخل كلمة المرور للتأكيد.</p>

      <h2>من غير التطبيق</h2>
      <p>لو مسحت التطبيق، اكتب بريدك وكلمة المرور هنا وحذف حسابك على طول.</p>
      <form id="f">
        <label for="email">البريد الإلكتروني</label>
        <input id="email" name="email" type="email" autocomplete="email" dir="ltr" required />
        <label for="password">كلمة المرور</label>
        <input id="password" name="password" type="password" autocomplete="current-password" dir="ltr" required />
        <button type="submit">حذف الحساب نهائيًا</button>
      </form>
      <div id="msg" class="note">بنحذف كل بياناتك: الحساب نفسه، المصادر اللي بتتابعها، المقالات المحفوظة، وتوكن الإشعارات. مفيش نسخة بترجع.</div>

      <h2>قبل الحذف</h2>
      <ul>
        <li>مش هتقدر ترجع الحساب بعد الحذف.</li>
        <li>لو حابب تحتفظ بحاجة، احفظ روابط المقالات المهمة الأول.</li>
        <li>لأي استفسار: no-reply@nileorbit.com</li>
        <li>إيه البيانات اللي بنجمعها؟ شوف <a href="/privacy" style="color:#34D399">سياسة الخصوصية</a>.</li>
      </ul>
    </div>
    <script>
      // A single anchored submit; no frameworks. The endpoint answers JSON.
      document.getElementById('f').addEventListener('submit', async (e) => {
        e.preventDefault();
        const msg = document.getElementById('msg');
        msg.className = 'note';
        msg.textContent = 'جاري الحذف…';
        try {
          const res = await fetch('/api/delete-account', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: document.getElementById('email').value,
              password: document.getElementById('password').value,
            }),
          });
          const json = await res.json().catch(() => ({}));
          if (res.ok && json.data && json.data.deleted) {
            document.getElementById('f').style.display = 'none';
            msg.className = 'ok';
            msg.textContent = 'تم حذف حسابك وكل بياناته. شكرًا لاستخدامك رئيس التحرير.';
          } else if (res.status === 429) {
            msg.className = 'err';
            msg.textContent = 'محاولات كثيرة. حاول تاني بعد ' + (json.retryAfterSeconds || 3600) + ' ثانية.';
          } else {
            msg.className = 'err';
            msg.textContent = 'البريد أو كلمة المرور غلط.';
          }
        } catch {
          msg.className = 'err';
          msg.textContent = 'تعذّر الاتصال. حاول مرة أخرى.';
        }
      });
    </script>
  </body>
</html>`);
});

app.get('/api/auth/me', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  const user = findUserById(userId);
  if (!user) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  return c.json({ data: { user: toSafeUser(user) } });
});

app.post('/api/auth/logout', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) {
    return c.json({ error: 'Unauthorized' }, 401);
  }

  return c.json({ data: { ok: true } });
});

// --- Follows routes (Bearer protected) ---

app.get('/api/follows', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const sourceIds = getFollowedSources(userId);
  return c.json({ data: { sourceIds } });
});

app.put('/api/follows/:sourceId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const sourceId = c.req.param('sourceId');
  const meta = getSourceMeta(sourceId);
  if (!meta) return c.json({ error: 'source not found' }, 404);
  const sourceIds = followSource(userId, sourceId);
  recordEvent('follow');
  return c.json({ data: { sourceIds } });
});

app.delete('/api/follows/:sourceId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const sourceId = c.req.param('sourceId');
  const sourceIds = unfollowSource(userId, sourceId);
  return c.json({ data: { sourceIds } });
});

app.get('/api/feed/following', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const sourceIds = getFollowedSources(userId);
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 200);
  const offset = Number(c.req.query('offset') ?? 0);
  const articles = getArticlesByFollowedSources(sourceIds, limit, offset);
  return c.json({
    data: articles.map((a) => withReactions(a, userId)),
    total: articles.length,
  });
});

// --- Saved articles routes (Bearer protected) ---

app.get('/api/saved', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 200);
  const offset = Number(c.req.query('offset') ?? 0);
  const savedIds = getSavedArticleIds(userId);
  const articles: Article[] = [];
  for (const id of savedIds) {
    const a = getArticleById(id);
    if (a) articles.push(a);
  }
  const page = articles.slice(offset, offset + limit);
  return c.json({ data: page.map((a) => withReactions(a, userId)), total: page.length });
});

app.get('/api/saved/:articleId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const articleId = c.req.param('articleId');
  const saved = isArticleSaved(userId, articleId);
  return c.json({ data: { saved } });
});

app.put('/api/saved/:articleId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const articleId = c.req.param('articleId');
  const article = getArticleById(articleId);
  if (!article) return c.json({ error: 'article not found' }, 404);
  const articleIds = saveArticle(userId, articleId);
  recordEvent('save');
  return c.json({ data: { ok: true, saved: true, articleIds } });
});

app.delete('/api/saved/:articleId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const articleId = c.req.param('articleId');
  const articleIds = unsaveArticle(userId, articleId);
  return c.json({ data: { ok: true, saved: false, articleIds } });
});

// --- Push notification routes (Bearer protected) ---

app.post('/api/push/register', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { token?: unknown; platform?: unknown; provider?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const platform = typeof body.platform === 'string' ? body.platform.trim() : '';
  const provider = typeof body.provider === 'string' ? body.provider.trim() : 'fcm';
  if (!token) return c.json({ error: 'token is required' }, 400);
  // Expo push tokens belong to a service this server no longer uses.
  if (isLegacyExpoToken(token)) {
    return c.json({ error: 'Expo push tokens are not supported; send the FCM token' }, 400);
  }
  if (provider !== 'fcm') {
    return c.json({ error: "provider must be 'fcm'" }, 400);
  }

  const record = registerPushToken(userId, token, platform || 'unknown', provider);
  return c.json({
    data: {
      token: record.token,
      enabled: record.enabled,
      mode: record.mode,
      provider: record.provider,
    },
  });
});

app.put('/api/push/preferences', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { token?: unknown; enabled?: unknown; mode?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) return c.json({ error: 'token is required' }, 400);
  if (body.mode !== undefined && !isValidMode(body.mode)) {
    return c.json({ error: "mode must be 'urgent' or 'all'" }, 400);
  }
  if (body.enabled !== undefined && typeof body.enabled !== 'boolean') {
    return c.json({ error: 'enabled must be a boolean' }, 400);
  }

  const record = updatePushPrefs(userId, token, {
    enabled: body.enabled as boolean | undefined,
    mode: body.mode as PushMode | undefined,
  });
  if (!record) return c.json({ error: 'not found' }, 404);
  return c.json({
    data: { token: record.token, enabled: record.enabled, mode: record.mode, provider: record.provider },
  });
});

app.get('/api/push/preferences', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  const token = (c.req.query('token') ?? '').trim();
  if (!token) return c.json({ error: 'token is required' }, 400);

  const record = getPushPrefs(userId, token);
  if (!record) return c.json({ error: 'not found' }, 404);
  return c.json({
    data: { token: record.token, enabled: record.enabled, mode: record.mode, provider: record.provider },
  });
});

app.delete('/api/push/register', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { token?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  if (!token) return c.json({ error: 'token is required' }, 400);

  unregisterPushToken(userId, token);
  return c.json({ data: { ok: true } });
});

// --- News & Feed routes ---

app.get('/api/feed', async (c) => {
  // NEVER wait on the network here (#58). This route used to block on the feed
  // sweep, so every reader waited for 29 feeds — up to 25s each — and the app looked
  // like it had opened but would not load. Stored data is served immediately; a
  // refresh starts in the background only when it is genuinely due.
  refreshInBackgroundIfDue(5 * 60 * 1000);
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 200);
  const offset = Number(c.req.query('offset') ?? 0);
  // Balanced across sources: one high-volume outlet could otherwise fill the
  // whole page. `max` is opt-in for callers that want the raw ceiling.
  const maxParam = Number(c.req.query('max'));
  const maxPerSource = Number.isFinite(maxParam) && maxParam > 0 ? maxParam : undefined;
  const viewerId = extractUserId(c.req.header('Authorization'));
  const grouped = c.req.query('grouped');

  if (grouped === '1' || grouped === 'true') {
    // Grouped shape: /api/feed?grouped=1 returns rows that are either an article
    // or a same-story cluster. The default shape is untouched for compatibility.
    // Clustering the whole store is the expensive part, so it is built once per
    // store version and shared by every reader until the next refresh lands.
    const page = groupedFeedPageCached(getStoreVersion(), getFeedArticles, offset, limit, maxPerSource, {
      serveStale: true,
    });
    return c.json({
      data: page.rows.map((row) =>
        row.kind === 'article'
          ? { kind: 'article' as const, article: withReactions(row.article, viewerId) }
          : {
              kind: 'cluster' as const,
              lead: withReactions(row.lead, viewerId),
              members: row.members.map((m) => withReactions(m, viewerId)),
              sourceCount: new Set(row.members.map((m) => m.sourceId)).size,
              isBreaking: row.members.some((m) => m.isBreaking),
            },
      ),
      total: page.totalArticles,
      totalRows: page.totalRows,
      grouped: true,
    });
  }

  const { articles, total } = getBalancedFeed(limit, offset, maxPerSource);

  // Mutes hide content for a signed-in user, server-side. Filtering happens after
  // balancing so a hidden article does not reshuffle everyone else's order, and
  // the page may legitimately come back shorter than `limit`.
  let visible = articles;
  if (viewerId) {
    const prefs = getPreferences(viewerId);
    if (prefs.mutedSources.length || prefs.mutedKeywords.length) {
      visible = articles.filter((a) => !isMuted(a, prefs));
    }
  }
  return c.json({ data: visible.map((a) => withReactions(a, viewerId)), total });
});

app.get('/api/sources', (c) => {
  return c.json({ data: getSources() });
});

app.get('/api/categories', (c) => {
  return c.json({ data: getCategories() });
});

app.get('/api/trending', (c) => {
  const limit = Math.min(Number(c.req.query('limit') ?? 20), 50);
  const viewerId = extractUserId(c.req.header('Authorization'));
  const articles = getTrending(limit);
  // Every list that renders a card carries counts and myReaction; the card is the
  // same component everywhere, so a list without them shows an empty capsule.
  return c.json({
    data: articles.map((a) => withReactions(a, viewerId)),
    total: articles.length,
  });
});

app.get('/api/sources/:id/articles', (c) => {
  const id = c.req.param('id');
  const source = getSourceMeta(id);
  if (!source) return c.json({ error: 'not found' }, 404);
  recordSourceView(id);
  const limit = Math.min(Number(c.req.query('limit') ?? 50), 200);
  const offset = Number(c.req.query('offset') ?? 0);
  const articles = getArticlesBySource(id, limit, offset);
  const viewerId = extractUserId(c.req.header('Authorization'));
  return c.json({ data: articles.map((a) => withReactions(a, viewerId)), source });
});

// Search across title, summary and source name (Arabic-normalized).
/**
 * The same reader extract, addressed by an article's URL.
 *
 * Surfaces that hold a URL but no stored id (a club-page news card built from the
 * corpus, a shared link) still need reader mode. The URL is not trusted for
 * anything but fetching: it is not echoed back, and only http(s) is accepted so the
 * route cannot be pointed at a local file or another scheme.
 */
app.get('/api/articles/reader', async (c) => {
  // The app sends `?id=` for an article it holds, and `?url=` for a surface that
  // only has the address. Only `url` was accepted at first, so every id-carrying
  // request answered 400 and the app fell back to the browser for EVERY article
  // — which is exactly the report that reader mode never opens (issue #52).
  const id = (c.req.query('id') ?? '').trim();
  if (id) {
    const article = getArticleById(id);
    // An unknown id is not a client error worth failing on: fall through to a
    // truthful "unreachable" so the app opens the browser instead of a blank sheet.
    if (!article) {
      return c.json({ data: { title: null, blocks: [], readable: false, reason: 'unreachable' } }, 200);
    }
    const reader = await readerArticle(article.url, { title: article.title });
    return c.json({ data: reader }, 200);
  }
  const raw = (c.req.query('url') ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return c.json({ error: 'id or http(s) url required' }, 400);
  const reader = await readerArticle(raw, { title: null });
  return c.json({ data: reader }, 200);
});

/**
 * A cleaned copy of a publisher page, for the in-app browser (#52).
 *
 * The WebView shows this instead of the live page, so the ads are absent from the
 * document rather than merely hidden. Returns 502 with a clear code when the
 * publisher refuses our server — the app then says so instead of showing a page full
 * of ads and calling it cleaned (measured: dostor.org resets TLS from this host).
 */
app.get('/api/articles/clean', async (c) => {
  const raw = (c.req.query('url') ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return c.json({ error: 'url must be http(s)' }, 400);
  const html = await cleanPage(raw);
  if (!html) {
    return c.json(
      { error: 'publisher not reachable from the server', code: 'NOT_REACHABLE' },
      502,
    );
  }
  // Served as HTML the WebView renders. A strict CSP is not added here because the
  // page's own inline styles and images are part of what makes it readable, and the
  // ad scripts have already been removed from the document.
  return c.html(html, 200);
});

app.get('/api/articles/:id', (c) => {
  const article = getArticleById(c.req.param('id'));
  if (!article) return c.json({ error: 'article not found' }, 404);
  const viewerId = extractUserId(c.req.header('Authorization'));
  return c.json({ data: withReactions(article, viewerId) });
});

/**
 * The article as reader blocks (#51).
 *
 * The app tries this first and renders the body in its own design, so the reader
 * sees the story and no ads. When the answer is `readable: false` the app falls
 * back to the source page in its WebView with ads blocked — that is why the reason
 * is a machine-readable code and not prose.
 *
 * Deliberately not cacheable at the edge beyond the short in-process cache: a
 * publisher that refused us once must be allowed to recover.
 */
/**
 * Start reading an article before the reader asks for it.
 *
 * The app calls this when an article's sheet opens. The slow part of reader mode is
 * the network — resolving a Google-News link, then the publisher's page — plus the
 * parse; by the time «اقرأ الخبر كاملاً» is tapped, the extraction is already
 * running or cached (10 min, readerService), and the reader request joins it. The
 * response is immediate and carries nothing.
 */
app.post('/api/articles/:id/warm', (c) => {
  const article = getArticleById(c.req.param('id'));
  if (!article) return c.body(null, 404);
  void readerArticle(article.url, { title: article.title }).catch(() => {});
  return c.body(null, 202);
});

app.get('/api/articles/:id/reader', async (c) => {
  const article = getArticleById(c.req.param('id'));
  if (!article) return c.json({ error: 'article not found' }, 404);
  const reader = await readerArticle(article.url, { title: article.title });
  return c.json(
    { data: reader },
    // A refused or empty extraction is a real answer, not a server error: the app
    // must be able to read it and fall back.
    200,
  );
});


/**
 * PUT /api/articles/:id/reaction — set or replace the caller's reaction.
 * Verified accounts only: reacting is account-bound (403 EMAIL_NOT_VERIFIED).
 * Tapping the same reaction again removes it, which the app expresses by
 * calling DELETE, so this endpoint always sets.
 */
app.put('/api/articles/:id/reaction', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  const articleId = c.req.param('id');
  if (!getArticleById(articleId)) return c.json({ error: 'article not found' }, 404);

  let body: { type?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (!isValidReaction(body.type)) {
    return c.json({ error: `type must be one of: ${REACTION_TYPES.join(', ')}` }, 400);
  }

  const rate = checkReactionRate(userId);
  if (!rate.allowed) {
    return c.json(
      { error: 'too many reactions', retryAfterSeconds: Math.ceil(rate.retryAfterMs / 1000) },
      429,
    );
  }

  const result = setReaction(articleId, userId, body.type);
  recordReaction(userId);
  return c.json({ data: result });
});

/** DELETE /api/articles/:id/reaction — remove the caller's reaction. */
app.delete('/api/articles/:id/reaction', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  const articleId = c.req.param('id');
  if (!getArticleById(articleId)) return c.json({ error: 'article not found' }, 404);

  const result = removeReaction(articleId, userId);
  return c.json({ data: result });
});

/** Public counts, allowed for everyone including guests. */
app.get('/api/articles/:id/reactions', (c) => {
  const articleId = c.req.param('id');
  if (!getArticleById(articleId)) return c.json({ error: 'article not found' }, 404);
  const viewerId = extractUserId(c.req.header('Authorization'));
  return c.json({
    data: {
      counts: countsFor(articleId),
      myReaction: myReaction(articleId, viewerId),
      emoji: REACTION_EMOJI,
    },
  });
});

/** GET /api/preferences — followed keywords and mutes for the caller. */
app.get('/api/preferences', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  const prefs = getPreferences(userId);
  return c.json({
    data: {
      keywords: prefs.keywords,
      mutedKeywords: prefs.mutedKeywords,
      mutedSources: prefs.mutedSources,
      limits: { keywords: MAX_FOLLOWED_KEYWORDS, mutedKeywords: MAX_MUTED_KEYWORDS },
    },
  });
});

/** POST /api/keywords {keyword, notify} — follow a keyword. */
app.post('/api/keywords', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { keyword?: unknown; notify?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.keyword !== 'string') return c.json({ error: 'keyword is required' }, 400);

  const result = addKeyword(userId, body.keyword, body.notify !== false);
  if (!result.ok) {
    if (result.error === 'limit') {
      return c.json({ error: `keyword limit reached (${MAX_FOLLOWED_KEYWORDS})` }, 409);
    }
    if (result.error === 'duplicate') return c.json({ error: 'already following' }, 409);
    return c.json({ error: 'keyword must be at least 2 characters' }, 400);
  }
  recordEvent('keyword_follow');
  return c.json({ data: { keywords: result.keywords } });
});

/** DELETE /api/keywords/:keyword */
app.delete('/api/keywords/:keyword', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  return c.json({ data: { keywords: removeKeyword(userId, c.req.param('keyword')) } });
});

/** PUT /api/keywords/:keyword/notify {notify} — per-keyword toggle. */
app.put('/api/keywords/:keyword/notify', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { notify?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.notify !== 'boolean') return c.json({ error: 'notify must be a boolean' }, 400);
  return c.json({
    data: { keywords: setKeywordNotify(userId, c.req.param('keyword'), body.notify) },
  });
});

/** POST /api/mutes {keyword} or {sourceId} */
app.post('/api/mutes', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { keyword?: unknown; sourceId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.keyword === 'string') {
    recordEvent('keyword_mute');
    return c.json({ data: { mutedKeywords: muteKeyword(userId, body.keyword) } });
  }
  if (typeof body.sourceId === 'string') {
    recordEvent('keyword_mute');
    return c.json({ data: { mutedSources: muteSource(userId, body.sourceId) } });
  }
  return c.json({ error: 'keyword or sourceId is required' }, 400);
});

/** DELETE /api/mutes?keyword=… or ?sourceId=… */
app.delete('/api/mutes', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  const keyword = c.req.query('keyword');
  const sourceId = c.req.query('sourceId');
  if (keyword) return c.json({ data: { mutedKeywords: unmuteKeyword(userId, keyword) } });
  if (sourceId) return c.json({ data: { mutedSources: unmuteSource(userId, sourceId) } });
  return c.json({ error: 'keyword or sourceId is required' }, 400);
});

app.get('/api/search', (c) => {
  const q = c.req.query('q') ?? '';
  const limit = Math.min(Math.max(Number(c.req.query('limit') ?? 50), 1), 200);
  const offset = Math.max(Number(c.req.query('offset') ?? 0), 0);
  // Count the query text only: no user, no IP, and nothing below 2 chars.
  recordQuery(q);
  const { articles, total } = searchArticles(q, limit, offset);
  const viewerId = extractUserId(c.req.header('Authorization'));
  return c.json({ data: articles.map((a) => withReactions(a, viewerId)), total });
});

// --- Admin: reaction statistics (aggregate counts only) ---

/**
 * Shared guard for /admin/*: 503 when no hash is configured, 401 with a
 * WWW-Authenticate challenge when credentials are missing or wrong, 429 after too
 * many failures. Returns a response to send, or null when the request may proceed.
 */
function guardAdmin(c: {
  req: { header: (n: string) => string | undefined };
  json: (b: unknown, s: 401 | 429 | 503) => Response;
}): Response | null {
  const hash = loadAdminHash();
  if (!hash) return c.json({ error: 'admin disabled' }, 503);

  const ip =
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'unknown';
  const rate = adminRateState(ip);
  if (!rate.allowed) {
    return c.json(
      { error: 'too many attempts', retryAfterSeconds: Math.ceil(rate.retryAfterMs / 1000) },
      429,
    );
  }

  const creds = parseBasicAuth(c.req.header('authorization'));
  if (!creds || creds.username !== ADMIN_USERNAME || !verifyAdminPassword(creds.password, hash)) {
    recordAdminFailure(ip);
    return c.json({ error: 'unauthorized' }, 401);
  }
  return null;
}

/** The challenge header, needed so browsers prompt. */
function adminChallenge(c: { header: (n: string, v: string) => void }): void {
  c.header('WWW-Authenticate', 'Basic realm="admin", charset="UTF-8"');
  c.header('X-Robots-Tag', 'noindex, nofollow, noarchive');
}

/** Build the aggregate for the current query string. */
function adminDataFromQuery(q: Record<string, string | undefined>): ReturnType<typeof aggregateReactions> {
  const period = isPeriod(q['period']) ? q['period'] : '7d';
  const sortParam = q['sort'];
  const sort =
    sortParam && (REACTION_TYPES as readonly string[]).includes(sortParam)
      ? (sortParam as (typeof REACTION_TYPES)[number])
      : 'total';
  const page = Math.max(1, Number(q['page'] ?? 1) || 1);
  const articles = getFeedArticles().map((a) => ({
    id: a.id,
    title: a.title,
    url: a.url,
    sourceName: a.sourceName,
    publishedAt: a.publishedAt,
  }));
  return aggregateReactions(getAllReactions(), articles, { period, sort, page });
}

app.get('/admin/reactions', (c) => {
  const denied = guardAdmin(c);
  if (denied) {
    if (denied.status === 401) adminChallenge(c);
    return denied;
  }
  adminChallenge(c);
  const data = adminDataFromQuery({
    period: c.req.query('period'),
    sort: c.req.query('sort'),
    page: c.req.query('page'),
  });
  return c.html(renderAdminPage(data));
});

app.get('/admin/reactions.csv', (c) => {
  const denied = guardAdmin(c);
  if (denied) {
    if (denied.status === 401) adminChallenge(c);
    return denied;
  }
  adminChallenge(c);
  const data = adminDataFromQuery({
    period: c.req.query('period'),
    sort: c.req.query('sort'),
    page: '1',
  });
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header(
    'Content-Disposition',
    `attachment; filename="reactions-${data.period}-${new Date().toISOString().slice(0, 10)}.csv"`,
  );
  return c.body(renderAdminCsv(data));
});

/** GET /privacy — the public privacy policy. Indexable on purpose (Play needs a
 * reachable policy URL), Arabic by default and English at ?lang=en. */
app.get('/privacy', (c) => {
  const lang = privacyLang(c.req.query('lang'));
  return c.html(renderPrivacyPage(privacyCopy(lang)));
});

/** Robots: keep crawlers out of /admin entirely. */
app.get('/robots.txt', (c) => {
  c.header('Content-Type', 'text/plain; charset=utf-8');
  return c.body('User-agent: *\nDisallow: /admin\nAllow: /\n');
});

// --- Usage beacon endpoints (unauthenticated, rate-limited, no identity) ---

/**
 * Shared guard for the beacons: a per-IP budget, plus the day's anonymous
 * device count. Nothing here reads or stores the caller's account.
 */
function guardBeacon(c: {
  req: { header: (n: string) => string | undefined };
  json: (b: unknown, s: 429) => Response;
}): Response | null {
  const ip =
    c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || c.req.header('x-real-ip') || 'unknown';
  const rate = beaconRateState(ip);
  if (!rate.allowed) {
    return c.json({ error: 'too many requests', retryAfterSeconds: Math.ceil(rate.retryAfterMs / 1000) }, 429);
  }
  recordBeaconHit(ip);
  // Count the device for today's DAU. The raw id is hashed and discarded.
  recordDevice(c.req.header('x-install-id'));
  return null;
}

/** POST /api/events/open {articleId} — the reader was opened. */
app.post('/api/events/open', async (c) => {
  const denied = guardBeacon(c);
  if (denied) return denied;
  let body: { articleId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.articleId !== 'string' || !body.articleId) {
    return c.json({ error: 'articleId is required' }, 400);
  }
  if (!getArticleById(body.articleId)) return c.json({ error: 'article not found' }, 404);
  recordOpen(body.articleId);
  return c.json({ ok: true });
});

/** POST /api/events/share {articleId} — the share sheet was used. */
app.post('/api/events/share', async (c) => {
  const denied = guardBeacon(c);
  if (denied) return denied;
  let body: { articleId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.articleId !== 'string' || !body.articleId) {
    return c.json({ error: 'articleId is required' }, 400);
  }
  if (!getArticleById(body.articleId)) return c.json({ error: 'article not found' }, 404);
  recordShare(body.articleId);
  return c.json({ ok: true });
});

/** GET /api/events/ping — app start: counts the device for today only. */
app.get('/api/events/ping', (c) => {
  const denied = guardBeacon(c);
  if (denied) return denied;
  return c.json({ ok: true });
});

// --- Admin: usage statistics (aggregate counts only) ---

/** Build the aggregate for the current query string. */
function statsDataFromQuery(q: Record<string, string | undefined>): ReturnType<typeof aggregateStats> {
  const period = isPeriod(q['period']) ? q['period'] : '7d';
  const articles = getAllArticles().map((a) => ({
    id: a.id,
    title: a.title,
    url: a.url,
    sourceName: a.sourceName,
    sourceId: a.sourceId,
    category: a.category,
  }));
  // Reaction timestamps only; the aggregation never sees a user id.
  const reactions = reactionRowsFromStore(getAllReactions());
  return aggregateStats(getAnalytics(), articles, reactions, userCounts(), {
    period,
    // All ten outlets, so a source with no opens shows 0 rather than vanishing.
    knownSources: getSources().map((s) => ({ id: s.id, name: s.name })),
  });
}

app.get('/admin/stats', (c) => {
  const denied = guardAdmin(c);
  if (denied) {
    if (denied.status === 401) adminChallenge(c);
    return denied;
  }
  adminChallenge(c);
  const data = statsDataFromQuery({ period: c.req.query('period') });
  return c.html(renderStatsPage(data));
});

app.get('/admin/stats.csv', (c) => {
  const denied = guardAdmin(c);
  if (denied) {
    if (denied.status === 401) adminChallenge(c);
    return denied;
  }
  adminChallenge(c);
  const data = statsDataFromQuery({ period: c.req.query('period') });
  c.header('Content-Type', 'text/csv; charset=utf-8');
  c.header(
    'Content-Disposition',
    `attachment; filename="stats-${data.period}-${new Date().toISOString().slice(0, 10)}.csv"`,
  );
  return c.body(renderStatsCsv(data));
});


// --- Twice-daily digest ---

/** The digest a reader sees: the newest one, filtered to their topics. */
app.get('/api/digest', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  // Anonymous readers get the default topic mix rather than nothing: the page is
  // useful before signing up, and it carries no personal data.
  const topics = topicsFor(userId);
  const digest = latestDigest();
  const items = digestForTopics(digest, topics);
  // Counted as an open on a synthetic id so it appears in /admin/stats. Only for
  // signed-in readers: an anonymous request is not tracked beyond the daily
  // device count, matching what the privacy page states.
  if (userId) recordOpen(`digest:${digest?.slot ?? 'none'}`);
  return c.json({
    data: {
      slot: digest?.slot ?? null,
      builtAt: digest?.builtAt ?? null,
      /** True when no digest could be built yet, so the app shows its empty state. */
      stale: digest === null,
      topics,
      items,
    },
  });
});

/** The reader's topic choice. */
app.get('/api/digest/topics', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { topics: topicsFor(userId), available: TOPIC_IDS, defaults: DEFAULT_TOPICS } });
});

app.put('/api/digest/topics', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  let body: { topics?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (!Array.isArray(body.topics)) return c.json({ error: 'topics must be an array' }, 400);
  const clean = body.topics.filter((t): t is TopicId => typeof t === 'string');
  return c.json({ data: { topics: setTopics(userId, clean) } });
});

/**
 * Operator view of the digest: which slot the app is showing, and what the last
 * build attempts did and why they failed. Since attempts live in memory, a
 * restart clears the list; the failure lines are also in the server log.
 */
app.get('/admin/digest', (c) => {
  const denied = guardAdmin(c);
  if (denied) {
    if (denied.status === 401) adminChallenge(c);
    return denied;
  }
  const digest = latestDigest();
  return c.json({
    data: {
      serving: digest ? { slot: digest.slot, builtAt: new Date(digest.builtAt).toISOString() } : null,
      running: digestState.running,
      attempts: digestState.history.map((h) => ({ ...h, at: new Date(h.at).toISOString() })),
    },
  });
});

/** Build one digest now. Operator-only in spirit: it costs money per call. */
app.post('/api/digest/build', async (c) => {
  const denied = guardAdmin(c);
  if (denied) {
    if (denied.status === 401) adminChallenge(c);
    return denied;
  }
  const result = await digestTick({ hasSlot: () => false });
  return c.json({ data: result });
});


// --- Football: matches, standings, team follows ---

/**
 * Public: what we cover, in display order.
 *
 * Sorted by the competition's own `priority` and served with the field, so the app
 * renders in served order and a future per-user ordering (#26) only has to reorder
 * data it already receives.
 */
app.get('/api/football/competitions', (c) => {
  // The reader's own order when they have arranged one (#26), the Egypt-first
  // default otherwise. `priority` is still served, so a client that shows the
  // default ranking has the number it needs.
  const userId = extractUserId(c.req.header('Authorization'));
  return c.json({
    data: competitionOrderFor(userId).map((x) => ({
      id: x.id,
      nameAr: x.nameAr,
      country: x.country,
      isCup: Boolean(x.isCup),
      priority: x.priority,
    })),
  });
});

/**
 * Matches for one Cairo day. `date` is YYYY-MM-DD; `unavailable` is honest when
 * the source could not be read, and the app shows «غير متاح» for that day.
 */
app.get('/api/football/matches', async (c) => {
  const date = (c.req.query('date') ?? todayCairo()).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return c.json({ error: 'date must be YYYY-MM-DD' }, 400);
  }
  const day = await loadDay(date);
  // The live minute (issue #36). ESPN publishes a real clock; FilGoal does not. The
  // clock is borrowed here, at the edge, so the cached day stays the fixture list
  // and nothing about a finished or upcoming row can change.
  const matches = await enrichLiveClocks(day.matches, date).catch(() => day.matches);
  // A signed-in reader also gets their followed teams marked, so the app can pin
  // them without a second round trip.
  const userId = extractUserId(c.req.header('Authorization'));
  const follows = userId ? getTeamFollows(userId).map((f) => f.name) : [];
  const leagues = userId ? getLeagueFollows(userId).map((f) => f.competitionId) : [];
  return c.json({
    data: {
      date: day.date,
      unavailable: day.unavailable,
      fetchedAt: day.fetchedAt,
      followedTeams: follows,
      followedLeagues: leagues,
      // Every competition we cover, in priority order, whether or not it has a
      // match today. Without this the app can only show the leagues that happened
      // to play, so a league with no fixture vanished from the screen entirely —
      // the user could not find الدوري المصري at all.
      // Same resolver as the competitions endpoint, so the day's groups and the
      // standings strip cannot disagree about the order (#26).
      competitions: competitionOrderFor(userId)
        // A competition added only so its page opens is listed on the days it
        // plays, not as an empty strip every day.
        .filter((x) => x.listWhenEmpty !== false || matches.some((m) => m.competitionId === x.id))
        .map((x) => ({
        id: x.id,
        nameAr: x.nameAr,
        // The group header's flag badge is chosen from the country, so it is
        // served with the list rather than guessed from the Arabic name.
        country: x.country,
        isCup: Boolean(x.isCup),
        priority: x.priority,
      })),
      // Each row carries its competition's rank, so a screen that groups them can
      // render in served order without holding a copy of the priority map.
      matches: matches.map((m) => {
        // Remember where each crest comes from, so the logo route can fetch and
        // cache the bytes without the app ever knowing a source URL.
        if (m.homeTeamId && m.dataSource === 'filgoal') {
          logoSources.set(`filgoal:${m.homeTeamId}`, `https://semedia.filgoal.com/Photos/Team/Medium/${m.homeTeamId}.png`);
        }
        if (m.awayTeamId && m.dataSource === 'filgoal') {
          logoSources.set(`filgoal:${m.awayTeamId}`, `https://semedia.filgoal.com/Photos/Team/Medium/${m.awayTeamId}.png`);
        }
        return {
          ...m,
          competitionPriority: competitionOf(m.competitionId)?.priority ?? 99,
        };
      }),
    },
  });
});

/**
 * The header's live dot.
 *
 * Deliberately small and cheap: it answers one question — is a match the reader
 * cares about running right now — and the app calls it on resume rather than
 * polling. `live` is false unless a followed team or the Egyptian league is
 * actually playing, because a dot that is always on means nothing.
 */
app.get('/api/football/live-status', async (c) => {
  const date = todayCairo();
  const day = await loadDay(date);
  // The dot must not stay on through a half-time interval, and only the borrowed
  // clock says which matches are actually being played (#36).
  const matches = await enrichLiveClocks(day.matches, date).catch(() => day.matches);
  const userId = extractUserId(c.req.header('Authorization'));
  const followed = userId ? getTeamFollows(userId).map((f) => f.name) : [];
  const live = hasLiveForReader(matches, followed);
  return c.json({
    data: {
      live,
      // What the dot stands for, so the tooltip/label can name it.
      matches: live
        ? matches
            .filter(
              (m) =>
                m.status === 'live' &&
                !m.halftime &&
                (m.competitionId === 'egyptian-premier' ||
                  followed.includes(m.home) ||
                  followed.includes(m.away)),
            )
            .map((m) => ({ home: m.home, away: m.away, homeScore: m.homeScore, awayScore: m.awayScore }))
        : [],
    },
  });
});

/**
 * A team page: its upcoming and recent matches, its competitions and its news.
 *
 * Built from the days we already cache, so opening a page costs no source request.
 * Returns 404 only when the name is empty; a club with no matches gets an honest
 * empty page rather than an error.
 */
app.get('/api/football/teams/:name', async (c) => {
  const name = decodeURIComponent(c.req.param('name') ?? '').trim();
  if (!name) return c.json({ error: 'team name is required' }, 400);
  // Warm what this page will read, so a first visit is not empty. The table matters
  // as much as the days: without it the club's league row came back null on the very
  // first request and only appeared after someone else had opened standings (#40).
  await Promise.all([
    ...[-1, 0, 1].map((offset) =>
      loadDay(todayCairo(Date.now() + offset * 86_400_000)).catch(() => null),
    ),
    loadStandings('egyptian-premier').catch(() => null),
  ]);
  const page = buildTeamPage(name);
  return c.json({ data: page });
});

/**
 * A competition page: its table, its fixtures and its results.
 *
 * This is where a league lives even on a day it does not play — the reason
 * «الدوري المصري» could not be found.
 */
app.get('/api/football/competitions/:id', async (c) => {
  const id = c.req.param('id');
  const other = id.startsWith(OTHER_COMPETITION_PREFIX);
  if (!other && !competitionOf(id)) return c.json({ error: 'unknown competition' }, 404);
  // Load the table and the surrounding days, so the page is complete on first open.
  await Promise.all([
    other ? null : loadStandings(id).catch(() => null),
    ...[0, 1, 2].map((offset) => loadDay(todayCairo(Date.now() + offset * 86_400_000)).catch(() => null)),
  ]);
  const page = buildCompetitionPage(id);
  if (!page) return c.json({ error: 'unknown competition' }, 404);
  // Register each crest's real source URL before the app can ask for it.
  for (const row of page.standings ?? []) {
    if (row.logoSource && row.teamId) {
      registerLogoSource(`yallakora:${row.teamId}`, row.logoSource);
    }
  }
  return c.json({
    data: {
      ...page,
      standings: page.standings?.map(({ logoSource: _s, ...r }) => r) ?? null,
    },
  });
});

/** One match, with the news our own corpus holds about its two teams. */
app.get('/api/football/matches/:id', async (c) => {
  const id = c.req.param('id');
  // An EMPTY date is not "today": it asked the day loader for a day called "", which
  // has no matches, so every match opened from a page that did not know the date
  // 404'd (`#44`: the club page passed `date: ''` and the match screen said
  // «تعذّر التحميل»). A missing or blank date now means today.
  const requested = (c.req.query('date') ?? '').trim();
  const date = requested || todayCairo();
  // Serve the day we already hold when it is from this Cairo day (#60). Measured:
  // the old code re-entered the day loader on every open, and its 60s live window
  // meant a reader paid the upstream fetch nearly every time.
  let day = getDayForMatchDetail(date) ?? (await loadDay(date));
  let match = day.matches.find((m) => m.id === id);
  if (!match) {
    // The id is the stable handle; the date is only how we find it. A club page links
    // a match from a day it no longer has cached, so fall back to the days around
    // today before giving up — that is a lookup, not a guess: the id must match.
    for (const offset of [-1, 1, -2, 2, 0]) {
      const other = todayCairo(Date.now() + offset * 86_400_000);
      if (other === date) continue;
      day = getDayForMatchDetail(other) ?? (await loadDay(other));
      match = day.matches.find((m) => m.id === id);
      if (match) break;
    }
  }
  if (!match) return c.json({ error: 'match not found' }, 404);
  // The live minute is borrowed at read time (#36): the day cache is the fixture
  // list, the clock is ESPN's, and a live match opened from a past day gets the
  // state it had then rather than a minute invented now.
  if (match.status === 'live') {
    const [withClock] = await enrichLiveClocks([match], date).catch(() => [match]);
    if (withClock) match = withClock;
  }
  // The commentator and coaches live on the provider's match page only, so they are
  // fetched when the reader opens the match, not on every day refresh.
  //
  // The stale-detail cache added in #60 was rolled back with the device cache (#59) by
  // user decision: "the situation before it was better". This is the plain fetch.
  const detail = await loadMatchDetail(match).catch(() => null);
  // The page was fetched anyway, so the commentator index learns from it for free.
  if (detail && match.dataSource === 'filgoal') recordAssignment(match, day.date, detail.commentators);
  return c.json({
    data: {
      match,
      detail,
      news: relatedNews(match.home, match.away, { competitionId: match.competitionId }),
      unavailable: day.unavailable,
    },
  });
});

/**
 * A commentator's profile and their matches (see commentators.ts).
 *
 * `id` is FilGoal's person id, which the match screen gets from `detail.commentators`.
 * Every field is what a source published; a field no source has is null, and the
 * screen leaves it out. `upcoming` holds the matches already announced within the
 * next seven days (FilGoal names commentators on match day), `recent` the latest
 * matches our own index saw them on.
 */
app.get('/api/football/commentators/:id', async (c) => {
  const id = c.req.param('id');
  if (!/^\d{1,10}$/.test(id)) return c.json({ error: 'bad id' }, 400);
  const profile = await loadCommentatorProfile(id).catch(() => null);
  const { upcoming, recent } = assignmentsFor(id);
  if (!profile && upcoming.length === 0 && recent.length === 0) {
    return c.json({ error: 'commentator not found' }, 404);
  }
  // A profile page that failed to load still has a name: the one the match page used.
  const knownName = [...upcoming, ...recent][0]?.commentators.find((x) => x.id === id)?.name ?? null;
  const toRow = (a: Assignment) => {
    // Status and score come from the day we already hold, when we hold it; nothing
    // is fetched for them.
    const live = getDayForMatchDetail(a.date)?.matches.find((m) => m.id === a.matchId) ?? null;
    return {
      matchId: a.matchId,
      date: a.date,
      kickoff: a.kickoff,
      home: a.home,
      away: a.away,
      competitionId: a.competitionId,
      competitionName: a.competitionName,
      homeLogo: a.homeLogo,
      awayLogo: a.awayLogo,
      channel: a.commentators.find((x) => x.id === id)?.channel ?? null,
      status: live?.status ?? null,
      homeScore: live?.homeScore ?? null,
      awayScore: live?.awayScore ?? null,
    };
  };
  return c.json({
    data: {
      profile: profile
        ? { ...profile, age: ageFrom(profile.birthDate) }
        : {
            id,
            name: knownName,
            photo: null,
            nationality: null,
            birthDate: null,
            age: null,
            bio: null,
            bioSource: null,
          },
      upcoming: upcoming.map(toRow),
      recent: recent.map(toRow),
    },
  });
});

/**
 * The follow screen's catalogue: club lists by section, each with its crest, its
 * league position and its next fixture.
 *
 * Built from the standings we already cache and the days we already hold, so it
 * adds no source traffic. A league whose table has never been read contributes
 * nothing rather than a guessed roster.
 */
app.get('/api/football/follow-catalog', async (c) => {
  // Warm the tables the screen shows, so a first visit is not an empty list.
  await Promise.all(
    [
      'egyptian-premier',
      'ita-serie-a',
      'esp-la-liga',
      'eng-premier',
      'ger-bundesliga',
      'saudi-pro-league',
    ].map((id) => loadStandings(id).catch(() => null)),
  );
  await Promise.all(
    [0, 1, 2].map((offset) =>
      loadDay(todayCairo(Date.now() + offset * 86_400_000)).catch(() => null),
    ),
  );
  // Register each crest's real source URL before the app can ask for it. Without
  // this the catalogue carries crest paths that 404 — the bug that made every
  // Egyptian crest a blank shield on the standings screen.
  const catalog = buildFollowCatalog({ userId: extractUserId(c.req.header('Authorization')) });
  const wanted = new Set(catalog.sections.flatMap((s) => s.teams.map((t) => t.competitionId)));
  for (const competitionId of wanted) {
    for (const table of getCachedStandings(competitionId)?.tables ?? []) {
      for (const row of table.rows) {
        if (row.logo && row.teamId) {
          const key = row.logo.split('/').pop();
          if (key) registerLogoSource(key, row.logoSource ?? null);
        }
      }
    }
  }
  return c.json({ data: catalog });
});

/**
 * Standings for one competition; `unavailable` when the source refused. */
app.get('/api/football/standings', async (c) => {
  const competitionId = (c.req.query('competition') ?? 'egyptian-premier').trim();
  if (!competitionOf(competitionId)) return c.json({ error: 'unknown competition' }, 400);
  const entry = await loadStandings(competitionId);
  // Standings rows carry a crest key; remember its real URL so the logo route can
  // fetch and cache it. FilGoal's are derived from the team id, Yallakora's are not.
  for (const table of entry.tables) {
    for (const row of table.rows) {
      if (row.logo && row.teamId) {
        const key = row.logo.split('/').pop();
        if (key) registerLogoSource(key, row.logoSource ?? null);
      }
    }
  }
  return c.json({
    data: {
      competitionId,
      unavailable: entry.unavailable,
      fetchedAt: entry.fetchedAt,
      tables: entry.tables.map((table) => ({
        ...table,
        rows: table.rows.map(({ logoSource: _internal, ...row }) => row),
      })),
    },
  });
});

// --- Per-user competition order (#26) ---
//
// A preference, not a permission: reading the order needs no account (a guest gets
// the default), and only the reader who owns the order can change it. It is stored
// per user for the reasons in competitionOrder.ts — the app is already account-bound
// for follows, and the server is what every screen renders its order from.

/** The caller's own order, plus the default so a client can show both. */
app.get('/api/football/competition-order', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  const order = userId ? getCompetitionOrder(userId) : [];
  return c.json({
    data: {
      // Empty means "never arranged": the served competition list is already in the
      // default order, so an empty array is the honest answer, not a 404.
      order,
      /** True when this is the reader's own arrangement rather than the default. */
      personalised: order.length > 0,
      defaultOrder: competitionOrderFor(null).map((x) => x.id),
    },
  });
});

/** Save the reader's order. Verified accounts only, exactly like a follow. */
app.put('/api/football/competition-order', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { order?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  const normalised = normaliseCompetitionOrder(body.order);
  if (normalised === null) {
    return c.json({ error: 'order must be an array of competition ids' }, 400);
  }
  if (normalised.length === 0) {
    // An empty list is a reset, not a saved order: storing [] would be
    // indistinguishable from never having arranged, so say so explicitly.
    return c.json({ error: 'order is empty — DELETE to reset' }, 400);
  }
  return c.json({
    data: { order: setCompetitionOrder(userId, normalised), personalised: true },
  });
});

/** Forget the saved order and fall back to the default. */
app.delete('/api/football/competition-order', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  clearCompetitionOrder(userId);
  return c.json({ data: { order: [], personalised: false } });
});

// --- Followed leagues ---
//
// Same verified gate and same switches as team follows. A league follow is additive:
// nothing here reads or writes the team-follow list.

/** The caller's followed competitions. */
app.get('/api/football/league-follows', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { leagues: getLeagueFollows(userId) } });
});

/** Follow a competition. Verified accounts only, exactly like a team. */
app.put('/api/football/league-follows', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { competitionId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.competitionId !== 'string' || !body.competitionId.trim()) {
    return c.json({ error: 'competitionId is required' }, 400);
  }
  const competition = competitionOf(body.competitionId.trim());
  if (!competition) return c.json({ error: 'unknown competition' }, 400);
  if (competition.isCup) {
    // A cup has no league table and its fixtures are not a league season; following
    // one would promise notifications we cannot honour.
    return c.json({ error: 'a cup cannot be followed' }, 400);
  }
  return c.json({
    data: { leagues: followLeague(userId, competition.id, competition.nameAr) },
  });
});

app.delete('/api/football/league-follows/:competitionId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { leagues: unfollowLeague(userId, c.req.param('competitionId')) } });
});

app.put('/api/football/league-follows/:competitionId/notify', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  let body: { notifyKickoff?: unknown; notifyFinal?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  const updated = setLeagueNotify(userId, c.req.param('competitionId'), {
    notifyKickoff: typeof body.notifyKickoff === 'boolean' ? body.notifyKickoff : undefined,
    notifyFinal: typeof body.notifyFinal === 'boolean' ? body.notifyFinal : undefined,
  });
  if (!updated) return c.json({ error: 'not followed' }, 404);
  return c.json({ data: { league: updated } });
});

/**
 * The matches the caller follows: one notification for every event in each (goals,
 * cards, substitutions, kick-off, half-time, full time). See matchWatch.ts.
 */
app.get('/api/football/match-watches', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { matches: getMatchWatches(userId) } });
});

/** Follow one match. Verified accounts only, like every follow. */
app.put('/api/football/match-watches', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;
  let body: { matchId?: unknown; date?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.matchId !== 'string' || !body.matchId.trim()) {
    return c.json({ error: 'matchId is required' }, 400);
  }
  const matchId = body.matchId.trim();
  const requested = typeof body.date === 'string' ? body.date.trim() : '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(requested) ? requested : todayCairo();
  // The match must exist on that day: the follow stores the names the push uses.
  const day = getDayForMatchDetail(date) ?? (await loadDay(date));
  const match = day.matches.find((m) => m.id === matchId);
  if (!match) return c.json({ error: 'match not found' }, 404);
  const result = watchMatch(userId, match, date);
  if (!result.ok) {
    return c.json(
      {
        error: result.reason === 'finished' ? 'match is over' : 'too many followed matches',
        code: result.reason,
      },
      result.reason === 'finished' ? 409 : 429,
    );
  }
  return c.json({ data: { matches: result.watches } });
});

/** Stop following a match. */
app.delete('/api/football/match-watches/:matchId', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { matches: unwatchMatch(userId, c.req.param('matchId')) } });
});

/** The caller's followed teams. */
app.get('/api/football/follows', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { teams: getTeamFollows(userId) } });
});

/** Follow a team. Verified accounts only, exactly like following a source. */
app.put('/api/football/follows', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  const gate = requireVerified(c);
  if (gate) return gate;

  let body: { team?: unknown; competitionId?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  if (typeof body.team !== 'string' || !body.team.trim()) {
    return c.json({ error: 'team is required' }, 400);
  }
  const competitionId = typeof body.competitionId === 'string' ? body.competitionId : 'egyptian-premier';
  if (!competitionOf(competitionId)) return c.json({ error: 'unknown competition' }, 400);
  return c.json({ data: { teams: followTeam(userId, body.team.trim(), competitionId) } });
});

/** Unfollow. */
app.delete('/api/football/follows/:team', (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  return c.json({ data: { teams: unfollowTeam(userId, c.req.param('team')) } });
});

/** Per-team notification switches (kickoff / goals / final). */
app.put('/api/football/follows/:team/notify', async (c) => {
  const userId = extractUserId(c.req.header('Authorization'));
  if (!userId) return c.json({ error: 'Unauthorized' }, 401);
  let body: { notifyKickoff?: unknown; notifyGoals?: unknown; notifyFinal?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'invalid JSON body' }, 400);
  }
  const updated = setTeamNotify(userId, c.req.param('team'), {
    notifyKickoff: typeof body.notifyKickoff === 'boolean' ? body.notifyKickoff : undefined,
    notifyGoals: typeof body.notifyGoals === 'boolean' ? body.notifyGoals : undefined,
    notifyFinal: typeof body.notifyFinal === 'boolean' ? body.notifyFinal : undefined,
  });
  if (!updated) return c.json({ error: 'not followed' }, 404);
  return c.json({ data: { follow: updated } });
});

/**
 * Team crests, served from our own cache.
 *
 * The app is given `/api/football/logo/<key>`, never a source URL, so a crest is
 * always our bytes. `key` is `provider:teamId`, and the source URL for each key is
 * carried on the match rows we already serve.
 */
const logoSources = new Map<string, string>();

app.get('/api/football/logo/:key', async (c) => {
  const key = c.req.param('key');
  // FilGoal crests are derived from the team id; Yallakora's were registered when
  // their standings were served. Passing null here lets `getCrest` consult both,
  // which is why a Yallakora crest used to 404 even though its row carried a logo.
  const sourceUrl = logoSources.get(key) ?? null;
  const crest = await getCrest({ key, sourceUrl });
  if (!crest) return c.body(null, 404);
  return c.body(new Uint8Array(crest.buffer), 200, {
    'Content-Type': crest.contentType,
    // Crests change rarely; a day is polite and keeps the screen fast.
    'Cache-Control': 'public, max-age=86400',
  });
});

/**
 * An outlet's icon, for the card of a story with no picture (#57). Our bytes, never
 * a hotlink; 404 when the outlet has none we can use, and the app draws a letter.
 */
app.get('/api/sources/:id/icon', async (c) => {
  const icon = await getSourceIcon(c.req.param('id'));
  if (!icon) return c.body(null, 404);
  return c.body(new Uint8Array(icon.buffer), 200, {
    'Content-Type': icon.contentType,
    'Cache-Control': 'public, max-age=604800',
  });
});

app.get('/health', (c) => c.json({ ok: true, crestCache: crestCacheStats() }));

const PORT = Number(process.env['PORT'] ?? 3001);
if (process.env['NODE_ENV'] !== 'test') {
  console.log(`[server] listening on http://localhost:${PORT}`);
  serve({ fetch: app.fetch, port: PORT });
  // Writes are coalesced and asynchronous now, so a deploy's SIGTERM must let the
  // pending ones land before the process goes.
  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      const done = (): never => process.exit(0);
      setTimeout(done, 5000).unref();
      Promise.all([flushDb(), flushAllWrites()]).finally(done);
    });
  }
}
