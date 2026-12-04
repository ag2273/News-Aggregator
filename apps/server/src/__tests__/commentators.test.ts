import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFilGoalCommentators, parseFilGoalDetail } from '../filgoal.js';
import {
  _resetCommentatorCaches,
  ageFrom,
  assignmentsFor,
  bioFromWikipediaSummary,
  birthDateFrom,
  loadCommentatorProfile,
  matchesToCheck,
  parseFilGoalPerson,
  recordAssignment,
  scanCommentatorAssignments,
} from '../commentators.js';
import type { MatchRow } from '../football.js';
import { app } from '../index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env['DATA_DIR'] ? path.resolve(process.env['DATA_DIR']) : path.resolve(__dirname, '../../../data');
const fixture = (name: string): string => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');

function row(over: Partial<MatchRow> = {}): MatchRow {
  return {
    id: 'fg-380369',
    competitionId: 'saudi-pro-league',
    competitionName: 'الدوري السعودي للمحترفين',
    home: 'النصر',
    away: 'القادسية',
    homeScore: null,
    awayScore: null,
    status: 'upcoming',
    statusText: 'لم تبدأ',
    kickoff: '20:00',
    round: null,
    url: 'https://www.filgoal.com/matches/380369',
    minute: null,
    dataSource: 'filgoal',
    channel: null,
    stadium: null,
    providerMatchId: '380369',
    ...over,
  } as MatchRow;
}

// 2026-12-04 12:00 Cairo.
const NOON = Date.parse('2026-12-04T10:00:00Z');

beforeEach(() => {
  fs.rmSync(path.join(DATA_DIR, 'commentator-assignments.json'), { force: true });
  _resetCommentatorCaches();
});

describe('commentators on a FilGoal match page', () => {
  it('reads every named commentator with its person id', () => {
    // Measured on an African Champions League page: the first channel had no
    // commentator, the second had one. The old reader took the first name only.
    const html = `{"TvCoverage":[{"TvChannelId":1,"TvChannelName":"الجزائرية الأولى","SatelliteName":"NileSat","CommenterId":null,"CommenterName":null},{"TvChannelId":2,"TvChannelName":"beIN SPORTS 2 HD","SatelliteName":"NileSat","CommenterId":117194,"CommenterName":"خليل البلوشي"}],"HomeTeamCoachName":"x"}`;
    expect(parseFilGoalCommentators(html)).toEqual([
      { id: '117194', name: 'خليل البلوشي', channel: 'بي إن سبورتس 2' },
    ]);
    expect(parseFilGoalDetail(html)!.commentator).toBe('خليل البلوشي');
  });

  it('ignores the other matches the page embeds', () => {
    const html = `"TvCoverage":[{"TvChannelName":"ثمانية","CommenterId":102443,"CommenterName":"مدحت شلبي"}] ... "TvCoverage":null ... "TvCoverage":[{"CommenterId":5,"CommenterName":"آخر"}]`;
    expect(parseFilGoalCommentators(html).map((c) => c.id)).toEqual(['102443']);
  });

  it('returns nothing when no commentator is named', () => {
    expect(parseFilGoalCommentators('"TvCoverage":[{"TvChannelName":"ثمانية","CommenterId":null,"CommenterName":null}]')).toEqual([]);
    expect(parseFilGoalCommentators('"TvCoverage":null')).toEqual([]);
  });
});

describe('the FilGoal person page', () => {
  it('reads the name, photo, nationality and birth date', () => {
    const person = parseFilGoalPerson(fixture('filgoal-person.html'));
    expect(person).toEqual({
      name: 'مدحت شلبي',
      hasPhoto: true,
      nationality: 'مصر',
      birthDate: '1944-12-05',
      role: 'معلق',
    });
  });

  it('treats placeholder birth dates as unknown, so no invented age is shown', () => {
    // FilGoal lists many commentators as born 01/01/1900 (aged 126).
    expect(birthDateFrom('01/01/1900 (126 سنة)')).toBeNull();
    expect(birthDateFrom('01/01/2001 (25 سنة)')).toBeNull();
    expect(birthDateFrom('06/06/1980 (46 سنة)')).toBe('1980-06-06');
    expect(birthDateFrom(null)).toBeNull();
  });

  it('computes the age in whole years', () => {
    expect(ageFrom('1980-06-06', NOON)).toBe(46);
    expect(ageFrom('1944-12-05', NOON)).toBe(81);
    expect(ageFrom('1944-12-04', NOON)).toBe(82);
    expect(ageFrom(null, NOON)).toBeNull();
  });
});

describe('the Wikipedia biography', () => {
  const page = {
    type: 'standard',
    description: 'معلق رياضي مصري',
    extract: 'مدحت شلبي معلق رياضي مصري ولاعب كرة قدم سابق.',
    content_urls: { mobile: { page: 'https://ar.m.wikipedia.org/wiki/x' } },
  };

  it('uses a page that is about a commentator', () => {
    expect(bioFromWikipediaSummary(page)).toEqual({
      bio: 'مدحت شلبي معلق رياضي مصري ولاعب كرة قدم سابق.',
      url: 'https://ar.m.wikipedia.org/wiki/x',
    });
  });

  it('rejects a namesake or a disambiguation page', () => {
    expect(bioFromWikipediaSummary({ ...page, description: 'سياسي', extract: 'سياسي مصري.' })).toBeNull();
    expect(bioFromWikipediaSummary({ ...page, type: 'disambiguation' })).toBeNull();
    expect(bioFromWikipediaSummary(null)).toBeNull();
  });
});

describe('the assignment index', () => {
  const shalaby = [{ id: '102443', name: 'مدحت شلبي', channel: 'ثمانية' }];

  it('lists announced matches within the week and recent past ones', () => {
    recordAssignment(row(), '2026-12-04', shalaby, NOON);
    recordAssignment(row({ id: 'fg-1', providerMatchId: '1', kickoff: '18:00' }), '2026-12-01', shalaby, NOON);
    recordAssignment(row({ id: 'fg-2', providerMatchId: '2' }), '2026-12-20', shalaby, NOON);
    recordAssignment(row({ id: 'fg-3', providerMatchId: '3' }), '2026-12-04', [], NOON);
    const { upcoming, recent } = assignmentsFor('102443', NOON);
    expect(upcoming.map((a) => a.matchId)).toEqual(['fg-380369']);
    expect(recent.map((a) => a.matchId)).toEqual(['fg-1']);
  });

  it('keeps a match listed while it is being played', () => {
    recordAssignment(row({ kickoff: '11:30' }), '2026-12-04', shalaby, NOON);
    expect(assignmentsFor('102443', NOON).upcoming).toHaveLength(1);
  });

  it('does not forget a name when a later read of the page has none', () => {
    recordAssignment(row(), '2026-12-04', shalaby, NOON);
    recordAssignment(row(), '2026-12-04', [], NOON + 1000);
    expect(assignmentsFor('102443', NOON).upcoming).toHaveLength(1);
  });

  it('only rechecks unannounced upcoming FilGoal matches', () => {
    recordAssignment(row({ id: 'fg-1', providerMatchId: '1' }), '2026-12-04', shalaby, NOON);
    recordAssignment(row({ id: 'fg-2', providerMatchId: '2' }), '2026-12-04', [], NOON);
    const rows = [
      row({ id: 'fg-1', providerMatchId: '1' }),
      row({ id: 'fg-2', providerMatchId: '2' }),
      row({ id: 'fg-4', providerMatchId: '4' }),
      row({ id: 'fg-5', providerMatchId: '5', status: 'finished' }),
      row({ id: 'yk-6', providerMatchId: null, dataSource: 'yallakora' }),
    ];
    expect(matchesToCheck(rows, NOON + 60_000).map((m) => m.id)).toEqual(['fg-4']);
    expect(matchesToCheck(rows, NOON + 3 * 60 * 60 * 1000).map((m) => m.id)).toEqual(['fg-2', 'fg-4']);
  });

  it('scans today and tomorrow and records what the pages say', async () => {
    const pages: string[] = [];
    const fetchImpl = (async (url: string) => {
      pages.push(String(url));
      const body = String(url).endsWith('/380369')
        ? '"TvCoverage":[{"TvChannelName":"ثمانية","CommenterId":102443,"CommenterName":"مدحت شلبي"}]'
        : '"TvCoverage":null';
      return new Response(body, { status: 200 });
    }) as unknown as typeof fetch;
    const result = await scanCommentatorAssignments({
      loadDayFn: async (d) => ({ matches: d === '2026-12-04' ? [row()] : [row({ id: 'fg-9', providerMatchId: '9' })] }),
      todayFn: (ms) => new Date((ms ?? 0) + 2 * 3600_000).toISOString().slice(0, 10),
      fetchImpl,
      pauseMs: 0,
      now: NOON,
    });
    expect(result).toEqual({ checked: 2, found: 1 });
    expect(pages).toEqual(['https://www.filgoal.com/matches/380369', 'https://www.filgoal.com/matches/9']);
    expect(assignmentsFor('102443', NOON).upcoming.map((a) => a.matchId)).toEqual(['fg-380369']);
  });
});

describe('GET /api/football/commentators/:id', () => {
  it('serves the profile and the announced matches', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOON);
    recordAssignment(row({ kickoff: '23:00' }), '2026-12-04', [{ id: '102443', name: 'مدحت شلبي', channel: 'ثمانية' }]);
    const person = fixture('filgoal-person.html');
    vi.stubGlobal('fetch', async (url: string) => {
      if (String(url).includes('/persons/102443')) return new Response(person, { status: 200 });
      if (String(url).includes('wikipedia')) {
        return Response.json({
          type: 'standard',
          description: 'معلق رياضي مصري',
          extract: 'مدحت شلبي معلق رياضي مصري.',
          content_urls: { mobile: { page: 'https://ar.m.wikipedia.org/wiki/x' } },
        });
      }
      return new Response('', { status: 404 });
    });
    try {
      const res = await app.request('/api/football/commentators/102443');
      expect(res.status).toBe(200);
      const { data } = (await res.json()) as {
        data: {
          profile: { name: string; photo: string; nationality: string; age: number; bio: string };
          upcoming: Array<{ matchId: string; date: string; channel: string }>;
        };
      };
      expect(data.profile.name).toBe('مدحت شلبي');
      expect(data.profile.photo).toBe('/api/football/logo/filgoal-person:102443');
      expect(data.profile.nationality).toBe('مصر');
            expect(data.profile.bio).toBe('مدحت شلبي معلق رياضي مصري.');
      expect(data.profile.age).toBe(81);
      expect(data.upcoming).toHaveLength(1);
      expect(data.upcoming[0]).toMatchObject({ matchId: 'fg-380369', date: '2026-12-04', channel: 'ثمانية' });
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('says 404 for a person nobody knows', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html></html>', { status: 200 }));
    try {
      const res = await app.request('/api/football/commentators/999');
      expect(res.status).toBe(404);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects an id that is not a number', async () => {
    const res = await app.request('/api/football/commentators/abc');
    expect(res.status).toBe(400);
  });

  it('caches a profile so a second open does not refetch', async () => {
    let calls = 0;
    const person = fixture('filgoal-person.html');
    const fetchImpl = (async (url: string) => {
      if (String(url).includes('/persons/')) calls += 1;
      return new Response(String(url).includes('/persons/') ? person : '{}', { status: 200 });
    }) as unknown as typeof fetch;
    await loadCommentatorProfile('102443', { fetchImpl });
    await loadCommentatorProfile('102443', { fetchImpl });
    expect(calls).toBe(1);
  });
});
