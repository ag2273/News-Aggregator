import { FEED_STALE_MS, isFeedStale } from '../lib/feedRefresh';

describe('home feed refresh on return', () => {
  const loadedAt = 1_800_000_000_000;

  it('does not refetch while the first load is still running', () => {
    expect(isFeedStale(null, loadedAt)).toBe(false);
  });

  it('keeps the feed after a short hop away', () => {
    expect(isFeedStale(loadedAt, loadedAt + 30_000)).toBe(false);
    expect(isFeedStale(loadedAt, loadedAt + FEED_STALE_MS - 1)).toBe(false);
  });

  it('refetches once the feed is older than the limit', () => {
    expect(isFeedStale(loadedAt, loadedAt + FEED_STALE_MS)).toBe(true);
    // The reported case: the app stayed alive in the background for a day.
    expect(isFeedStale(loadedAt, loadedAt + 24 * 60 * 60_000)).toBe(true);
  });
});
