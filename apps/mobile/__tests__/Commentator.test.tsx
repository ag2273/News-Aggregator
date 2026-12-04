import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ id: '117194', date: '2026-12-04' }),
  Stack: { Screen: () => null },
}));
jest.mock('@react-native-firebase/crashlytics', () => ({ __esModule: true, default: () => null }));
jest.mock('@react-native-firebase/app', () => ({ __esModule: true, default: () => null }));

const mockCommentator = jest.fn();
const mockMatch = jest.fn();
jest.mock('../lib/api', () => {
  const actual = jest.requireActual('../lib/api');
  return {
    ...actual,
    fetchCommentator: (...a: unknown[]) => mockCommentator(...a),
    fetchMatch: (...a: unknown[]) => mockMatch(...a),
    fetchTeamFollows: () => Promise.resolve([]),
  };
});
jest.mock('../lib/auth', () => ({
  useAuth: () => ({ user: null, token: null, loading: false, emailVerified: false, signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(), deleteAccount: jest.fn(), refreshSession: jest.fn() }),
}));
jest.mock('../components/ArticleSheet', () => ({ useArticleSheet: () => ({ open: jest.fn(), close: jest.fn(), isOpen: false }) }));
jest.mock('../components/AccountGate', () => ({
  useAccountGate: () => ({ openWith: jest.fn(), open: jest.fn(), allowed: false, mode: 'signin', visible: false, dismiss: jest.fn(), currentMode: 'signin' }),
  AccountGateSheet: () => null,
}));

import CommentatorScreen from '../app/commentator/[id]';
import MatchCenterScreen from '../app/matches/[id]';
import { matchDayLabel } from '../lib/dates';

const row = (over: Record<string, unknown> = {}) => ({
  matchId: 'fg-379238', date: '2026-12-04', kickoff: '21:00', home: 'مولودية الجزائر', away: 'الزمالك',
  competitionId: 'caf-champions', competitionName: 'دوري أبطال إفريقيا', homeLogo: null, awayLogo: null,
  channel: 'بي إن سبورتس 2', status: 'upcoming', homeScore: null, awayScore: null, ...over,
});

beforeEach(() => jest.clearAllMocks());

describe('commentator page', () => {
  it('shows the profile fields and opens a match', async () => {
    mockCommentator.mockResolvedValue({
      profile: {
        id: '117194', name: 'خليل البلوشي', photo: null, nationality: 'عمان', age: 47,
        bio: 'معلق رياضي عماني.', bioSource: { name: 'ويكيبيديا', url: 'https://ar.m.wikipedia.org/wiki/x' },
      },
      upcoming: [row()],
      recent: [row({ matchId: 'fg-1', date: '2026-11-28', home: 'الهلال', away: 'النصر', homeScore: 2, awayScore: 1, status: 'finished' })],
    });
    render(<CommentatorScreen />);
    await waitFor(() => expect(screen.getByText('خليل البلوشي')).toBeTruthy());
    expect(screen.getByText('عمان')).toBeTruthy();
    expect(screen.getByText('47 سنة')).toBeTruthy();
    expect(screen.getByText('معلق رياضي عماني.')).toBeTruthy();
    expect(screen.getByText('المصدر: ويكيبيديا')).toBeTruthy();
    expect(screen.getByText('آخر مباريات علّق عليها')).toBeTruthy();
    expect(screen.getByText('2 - 1')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('مولودية الجزائر ضد الزمالك'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/matches/[id]', params: { id: 'fg-379238', date: '2026-12-04' } });
  });

  it('leaves out what the sources do not have', async () => {
    mockCommentator.mockResolvedValue({
      profile: { id: '235147', name: 'يوسف عطوة', photo: null, nationality: 'مصر', age: null, bio: null, bioSource: null },
      upcoming: [],
      recent: [],
    });
    render(<CommentatorScreen />);
    await waitFor(() => expect(screen.getByText('يوسف عطوة')).toBeTruthy());
    expect(screen.queryByText(/سنة$/)).toBeNull();
    expect(screen.queryByText(/المصدر/)).toBeNull();
    expect(screen.getByText('مفيش مباريات متعلنة لسه')).toBeTruthy();
    expect(screen.queryByText('آخر مباريات علّق عليها')).toBeNull();
  });
});

describe('the match screen links the commentator', () => {
  it('opens the commentator page from the button', async () => {
    mockMatch.mockResolvedValue({
      match: {
        id: 'fg-379238', competitionId: 'caf-champions', competitionName: 'دوري أبطال إفريقيا',
        home: 'مولودية الجزائر', away: 'الزمالك', homeScore: null, awayScore: null,
        status: 'upcoming', statusText: 'لم تبدأ', kickoff: '21:00', round: null, minute: null, channel: 'بي إن سبورتس 2',
      },
      detail: {
        commentator: 'خليل البلوشي',
        commentators: [{ id: '117194', name: 'خليل البلوشي', channel: 'بي إن سبورتس 2' }],
        channel: null, homeCoach: null, awayCoach: null, lineups: null,
      },
      news: [],
      unavailable: false,
    });
    render(<MatchCenterScreen />);
    await waitFor(() => expect(screen.getByLabelText('خليل البلوشي — صفحة المعلق')).toBeTruthy());
    fireEvent.press(screen.getByLabelText('خليل البلوشي — صفحة المعلق'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/commentator/[id]', params: { id: '117194' } });
  });
});

describe('matchDayLabel', () => {
  it('uses the Egyptian day words', () => {
    expect(matchDayLabel('2026-12-04', '2026-12-04')).toBe('النهارده');
    expect(matchDayLabel('2026-12-05', '2026-12-04')).toBe('بكره');
    expect(matchDayLabel('2026-12-03', '2026-12-04')).toBe('امبارح');
    expect(matchDayLabel('2026-11-28', '2026-12-04')).toBe('السبت 28 نوفمبر');
  });
});
