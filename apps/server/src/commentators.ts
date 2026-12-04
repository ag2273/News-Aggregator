// Commentator profiles: who a commentator is, and which matches they are on.
//
// WHERE THE DATA COMES FROM (measured 2026-12-04):
//   * FilGoal's match page names the commentator with a stable person id
//     (`TvCoverage[].CommenterId`), and `/persons/<id>` is a profile page with the
//     name, a photo, the nationality and a birth date. It has NO biography.
//   * Many birth dates there are placeholders: `01/01/1900` (an age of 126) for
//     commentators whose date FilGoal does not know. A 1 January date is treated
//     as unknown, so no invented age ever reaches the screen.
//   * The short biography comes from the Arabic Wikipedia summary, and only when
//     that page describes a commentator; most junior commentators have none.
//   * FilGoal publishes a match's commentator on MATCH DAY only. A scan of all 266
//     upcoming matches over the next eight days found commentators on that day's
//     matches and on no other day. So "the next seven days" in practice means the
//     matches already announced, mostly today's.
//
// LOAD. The server is a phone, so the scan is small and slow on purpose:
//   * every SCAN_INTERVAL_MS, today's and tomorrow's FilGoal matches that have not
//     started and have no commentator recorded yet, one page at a time;
//   * at most MAX_PAGES_PER_SCAN pages per pass;
//   * a match a reader opens is recorded for free from the page already fetched.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { remember } from './boundedCache.js';
import { getPage, type MatchRow } from './football.js';
import { FILGOAL_BASE, parseFilGoalCommentators, type FilGoalCommentator } from './filgoal.js';
import { coalescedWriter } from './coalescedWrite.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rawDataDir = process.env['DATA_DIR'] || process.env['RAILWAY_VOLUME_MOUNT_PATH'];
const DATA_DIR = rawDataDir ? path.resolve(rawDataDir) : path.resolve(__dirname, '../../data');
const ASSIGNMENTS_FILE = path.join(DATA_DIR, 'commentator-assignments.json');

/** How often the background scan runs. */
export const SCAN_INTERVAL_MS = 3 * 60 * 60 * 1000;
/** Upper bound on match pages one scan reads. */
export const MAX_PAGES_PER_SCAN = 120;
/** Pause between two match pages in a scan, to stay polite to the source. */
const SCAN_PAUSE_MS = 1500;
/** Assignments older than this are dropped from the store. */
const RETENTION_DAYS = 30;
/** How far ahead the profile lists matches. */
export const UPCOMING_DAYS = 7;
/** A match counts as "now" (not yet past) for this long after kick-off. */
const MATCH_LENGTH_MS = 2 * 60 * 60 * 1000;
/** Cairo is UTC+2 in winter; the rest of the football code uses the same offset. */
const CAIRO_OFFSET_MS = 2 * 60 * 60 * 1000;

// --- Profile ---

export interface CommentatorProfile {
  id: string;
  name: string;
  /** Our own photo URL (`/api/football/logo/filgoal-person:<id>`), never a hotlink. */
  photo: string | null;
  nationality: string | null;
  /** `YYYY-MM-DD`, or null when the source has none or a placeholder. */
  birthDate: string | null;
  bio: string | null;
  /** Where the biography came from, so the screen can credit it. */
  bioSource: { name: string; url: string } | null;
}

/** The fields FilGoal's person page carries. */
export interface FilGoalPerson {
  name: string;
  hasPhoto: boolean;
  nationality: string | null;
  birthDate: string | null;
  /** FilGoal's own role label, e.g. «معلق». */
  role: string | null;
}

function clean(text: string): string {
  return text.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Read a FilGoal `/persons/<id>` page.
 *
 * The page's header block holds the name in `<h1>`, the role in brackets after it,
 * and an info list (`الجنسية`, `تاريخ الميلاد`, `مكان الميلاد`).
 */
export function parseFilGoalPerson(html: string): FilGoalPerson | null {
  if (!html) return null;
  const info = html.match(/<div id="player_info"[^>]*>([\s\S]*?)<\/div>/);
  const name = clean(info?.[1]?.match(/<h1>([\s\S]*?)<\/h1>/)?.[1] ?? '');
  if (!name) return null;
  const role =
    html.match(/data-player-position="([^"]*)"/)?.[1]?.trim() ||
    clean(info?.[1]?.match(/\(\s*([^)]+?)\s*\)/)?.[1] ?? '') ||
    null;
  const field = (label: string): string | null => {
    const m = html.match(new RegExp(`<li[^>]*>\\s*<b>\\s*${label}\\s*:?\\s*</b>([\\s\\S]*?)</li>`));
    const value = m ? clean(m[1]!) : '';
    return value || null;
  };
  const nationality = field('الجنسية');
  const birthRaw = field('تاريخ الميلاد');
  const hasPhoto = /Photos\/Person\/[^"']*\.(?:png|jpg|jpeg|webp)/i.test(html);
  return { name, hasPhoto, nationality, birthDate: birthDateFrom(birthRaw), role };
}

/**
 * `05/12/1944 (81 سنة)` as `1944-12-05`, or null when it is not a real date.
 *
 * FilGoal writes 01/01/1900 when it does not know, and other 1 January dates look
 * like the same placeholder with a guessed year (a commentator listed as 01/01/2001,
 * aged 25). Better no age than a made-up one, so every 1 January is unknown.
 */
export function birthDateFrom(raw: string | null): string | null {
  const m = raw?.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (year <= 1900 || (day === 1 && month === 1)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const now = new Date();
  if (year > now.getUTCFullYear() - 15) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Whole years from a `YYYY-MM-DD` birth date to `now`, in Cairo time. */
export function ageFrom(birthDate: string | null, now: number = Date.now()): number | null {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split('-').map(Number) as [number, number, number];
  const today = new Date(now + CAIRO_OFFSET_MS);
  let age = today.getUTCFullYear() - y;
  const beforeBirthday =
    today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age >= 0 && age < 110 ? age : null;
}

/**
 * The first sentences of the Arabic Wikipedia summary, when the page is about a
 * commentator.
 *
 * Wikipedia is matched by name, and names repeat, so the page must say it is about
 * a commentator («معلق») before it is used. A missing page, a disambiguation page,
 * or a page about someone else gives no biography.
 */
export function bioFromWikipediaSummary(json: unknown): { bio: string; url: string } | null {
  if (!json || typeof json !== 'object') return null;
  const page = json as Record<string, unknown>;
  if (page['type'] !== 'standard') return null;
  const extract = typeof page['extract'] === 'string' ? page['extract'].trim() : '';
  const description = typeof page['description'] === 'string' ? page['description'] : '';
  if (!extract) return null;
  if (!/معلق|التعليق الرياضي/.test(`${description} ${extract}`)) return null;
  const urls = page['content_urls'] as { mobile?: { page?: string }; desktop?: { page?: string } } | undefined;
  const url = urls?.mobile?.page ?? urls?.desktop?.page ?? null;
  if (!url) return null;
  return { bio: shortBio(extract), url };
}

/** At most ~320 characters, cut at a sentence end when there is one. */
function shortBio(text: string): string {
  const limit = 320;
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('،'));
  return end > 120 ? cut.slice(0, end + 1).trim() : `${cut.trim()}…`;
}

async function fetchWikipediaBio(
  name: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ bio: string; url: string } | null> {
  try {
    const title = encodeURIComponent(name.trim().replace(/\s+/g, '_'));
    const res = await fetchImpl(`https://ar.wikipedia.org/api/rest_v1/page/summary/${title}?redirect=true`, {
      headers: { 'User-Agent': 'NewsAggregator/1.0 (commentator profiles)', Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return bioFromWikipediaSummary(await res.json());
  } catch {
    return null;
  }
}

/** A profile changes rarely; a day keeps the person page to one fetch a day. */
const PROFILE_TTL_MS = 24 * 60 * 60 * 1000;
const profileCache = new Map<string, { at: number; profile: CommentatorProfile | null }>();
const profileInFlight = new Map<string, Promise<CommentatorProfile | null>>();

/** Test seam. */
export function _resetCommentatorCaches(): void {
  profileCache.clear();
  profileInFlight.clear();
  assignments = null;
}

/** The profile for a FilGoal person id, or null when FilGoal has no such person. */
export async function loadCommentatorProfile(
  id: string,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<CommentatorProfile | null> {
  if (!/^\d+$/.test(id)) return null;
  const hit = profileCache.get(id);
  if (hit && Date.now() - hit.at < PROFILE_TTL_MS) return hit.profile;
  const running = profileInFlight.get(id);
  if (running) return running;
  const job = (async (): Promise<CommentatorProfile | null> => {
    const html = await getPage(`${FILGOAL_BASE}/persons/${id}`, options.fetchImpl);
    const person = html ? parseFilGoalPerson(html) : null;
    // A failed fetch is not cached as "no such person"; only a real page is.
    if (!person) {
      if (html) profileCache.set(id, { at: Date.now(), profile: null });
      return null;
    }
    const wiki = await fetchWikipediaBio(person.name, options.fetchImpl);
    const profile: CommentatorProfile = {
      id,
      name: person.name,
      photo: person.hasPhoto ? `/api/football/logo/filgoal-person:${id}` : null,
      nationality: person.nationality,
      birthDate: person.birthDate,
      bio: wiki?.bio ?? null,
      bioSource: wiki ? { name: 'ويكيبيديا', url: wiki.url } : null,
    };
    remember(profileCache, id, { at: Date.now(), profile }, 500, (e) => Date.now() - e.at >= PROFILE_TTL_MS);
    return profile;
  })();
  profileInFlight.set(id, job);
  try {
    return await job;
  } finally {
    profileInFlight.delete(id);
  }
}

// --- Assignments ---

/** One match with the commentators its page named. */
export interface Assignment {
  /** Our match id (`fg-<FilGoal id>`), which the match screen opens. */
  matchId: string;
  date: string;
  kickoff: string | null;
  home: string;
  away: string;
  competitionId: string;
  competitionName: string;
  homeLogo: string | null;
  awayLogo: string | null;
  commentators: FilGoalCommentator[];
  /** When we last read this match's page. */
  checkedAt: number;
}

type AssignmentStore = Record<string, Assignment>;
let assignments: AssignmentStore | null = null;

function loadAssignments(): AssignmentStore {
  if (assignments) return assignments;
  try {
    assignments = JSON.parse(fs.readFileSync(ASSIGNMENTS_FILE, 'utf8')) as AssignmentStore;
  } catch {
    assignments = {};
  }
  return assignments;
}

const writeAssignments = coalescedWriter(ASSIGNMENTS_FILE, () => JSON.stringify(loadAssignments()));

/** Drop assignments past the retention window. */
function prune(store: AssignmentStore, now: number): void {
  const oldest = cairoDay(now - RETENTION_DAYS * 86_400_000);
  for (const [key, a] of Object.entries(store)) if (a.date < oldest) delete store[key];
}

function cairoDay(ms: number): string {
  return new Date(ms + CAIRO_OFFSET_MS).toISOString().slice(0, 10);
}

/** The kick-off instant of a stored match, or the end of its day when unknown. */
function kickoffMs(a: { date: string; kickoff: string | null }): number {
  const clock = a.kickoff && /^\d{2}:\d{2}$/.test(a.kickoff) ? a.kickoff : '23:59';
  return Date.parse(`${a.date}T${clock}:00Z`) - CAIRO_OFFSET_MS;
}

/**
 * Record what a FilGoal match page said about its commentators.
 *
 * Called by the scan and by the match screen's own fetch, so a reader opening a
 * match keeps the index fresh at no cost. A page with no commentator still records
 * the check, so the scan knows it looked.
 */
export function recordAssignment(
  match: MatchRow,
  date: string,
  commentators: FilGoalCommentator[],
  now: number = Date.now(),
): void {
  if (match.dataSource !== 'filgoal' || !match.providerMatchId) return;
  const store = loadAssignments();
  const previous = store[match.id];
  // A page that drops a name it showed earlier (seen around kick-off on some
  // sources) does not erase the assignment we already know.
  const keep = commentators.length ? commentators : (previous?.commentators ?? []);
  store[match.id] = {
    matchId: match.id,
    date,
    kickoff: match.kickoff,
    home: match.home,
    away: match.away,
    competitionId: match.competitionId,
    competitionName: match.competitionName,
    homeLogo: match.homeLogo ?? null,
    awayLogo: match.awayLogo ?? null,
    commentators: keep,
    checkedAt: now,
  };
  prune(store, now);
  writeAssignments();
}

/** A commentator's matches: announced from now on, and the recent past. */
export function assignmentsFor(
  commentatorId: string,
  now: number = Date.now(),
): { upcoming: Assignment[]; recent: Assignment[] } {
  const store = loadAssignments();
  const mine = Object.values(store).filter((a) => a.commentators.some((c) => c.id === commentatorId));
  const horizon = now + UPCOMING_DAYS * 86_400_000;
  const upcoming = mine
    .filter((a) => kickoffMs(a) + MATCH_LENGTH_MS > now && kickoffMs(a) <= horizon)
    .sort((a, b) => kickoffMs(a) - kickoffMs(b));
  const recent = mine
    .filter((a) => kickoffMs(a) + MATCH_LENGTH_MS <= now)
    .sort((a, b) => kickoffMs(b) - kickoffMs(a))
    .slice(0, 10);
  return { upcoming, recent };
}

/**
 * Which of a day's matches the scan should read.
 *
 * FilGoal rows only (the only source that names commentators), not started, and
 * either never checked or checked before the last scan interval without a name.
 */
export function matchesToCheck(rows: MatchRow[], now: number = Date.now()): MatchRow[] {
  const store = loadAssignments();
  return rows.filter((m) => {
    if (m.dataSource !== 'filgoal' || !m.providerMatchId) return false;
    if (m.status !== 'upcoming') return false;
    const known = store[m.id];
    if (!known) return true;
    if (known.commentators.length) return false;
    return now - known.checkedAt >= SCAN_INTERVAL_MS - 60_000;
  });
}

/**
 * One background pass over today's and tomorrow's FilGoal matches.
 *
 * `loadDayFn` is the football service's own day loader (cached), so the scan adds
 * no day-list traffic of its own.
 */
export async function scanCommentatorAssignments(options: {
  loadDayFn: (date: string) => Promise<{ matches: MatchRow[] }>;
  todayFn: (offsetMs?: number) => string;
  fetchImpl?: typeof fetch;
  pauseMs?: number;
  now?: number;
}): Promise<{ checked: number; found: number }> {
  const now = options.now ?? Date.now();
  let checked = 0;
  let found = 0;
  for (const offset of [0, 1]) {
    const date = options.todayFn(now + offset * 86_400_000);
    const day = await options.loadDayFn(date).catch(() => null);
    if (!day) continue;
    for (const match of matchesToCheck(day.matches, now)) {
      if (checked >= MAX_PAGES_PER_SCAN) return { checked, found };
      const html = await getPage(`${FILGOAL_BASE}/matches/${match.providerMatchId}`, options.fetchImpl);
      checked += 1;
      if (html) {
        const commentators = parseFilGoalCommentators(html);
        if (commentators.length) found += 1;
        recordAssignment(match, date, commentators, Date.now());
      }
      const pause = options.pauseMs ?? SCAN_PAUSE_MS;
      if (pause > 0) await new Promise((r) => setTimeout(r, pause));
    }
  }
  return { checked, found };
}
