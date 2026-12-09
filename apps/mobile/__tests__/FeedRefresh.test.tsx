import { FEED_STALE_MS, isFeedStale, mergeFreshPage } from '../lib/feedRefresh';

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

describe('home feed refresh while open', () => {
  const a = (id: string, category = 'sports') => ({ id, category });
  const current = [a('c1'), a('c2', 'politics'), a('c3'), a('c4')];

  it('shows the fresh page at the top of the deck', () => {
    const fresh = [a('n1'), a('c1'), a('c2', 'politics')];
    const r = mergeFreshPage(current, fresh, 0, null);
    expect(r.articles.map((x) => x.id)).toEqual(['n1', 'c1', 'c2']);
    expect(r.index).toBe(0);
    expect(r.replaced).toBe(true);
  });

  it('keeps the same card in front for a reader down the deck', () => {
    const fresh = [a('n1'), a('n2', 'politics'), a('c1'), a('c2', 'politics')];
    const r = mergeFreshPage(current, fresh, 2, null);
    expect(r.articles.map((x) => x.id)).toEqual(['n1', 'n2', 'c1', 'c2', 'c3', 'c4']);
    expect(r.articles[r.index].id).toBe(current[2].id);
    expect(r.added).toBe(2);
  });

  it('moves the index by the new stories the active pill shows', () => {
    const fresh = [a('n1'), a('n2', 'politics'), a('c1')];
    const r = mergeFreshPage(current, fresh, 1, 'sports');
    const shown = r.articles.filter((x) => x.category === 'sports');
    // Before: sports deck c1, c3, c4 with c3 in front.
    expect(shown[r.index].id).toBe('c3');
  });

  it('changes nothing when there is nothing new', () => {
    const r = mergeFreshPage(current, [a('c1'), a('c2', 'politics')], 3, null);
    expect(r.articles).toEqual(current);
    expect(r.index).toBe(3);
  });
});
