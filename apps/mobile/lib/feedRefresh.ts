/**
 * When the home feed should fetch again on its own.
 *
 * Home loaded the feed once, on mount, and never again. That went unnoticed while
 * Android kept killing the app in the background (every return was a cold start),
 * but once the app is allowed to run in the background (#87, battery
 * "Unrestricted") the same screen stays mounted for days and shows the stories it
 * fetched when it was first opened.
 *
 * The feed now reloads when the reader comes back to it (app returns to the
 * foreground, or home regains focus) and the last load is older than this.
 * A short hop to another app or screen keeps the reader's place in the deck.
 */
export const FEED_STALE_MS = 3 * 60_000;

/** Is a feed loaded at `lastLoadedAt` too old to show without fetching again? */
export function isFeedStale(lastLoadedAt: number | null, now: number = Date.now()): boolean {
  if (lastLoadedAt === null) return false; // the first load is still running
  return now - lastLoadedAt >= FEED_STALE_MS;
}

/** While home stays open in the foreground, look for new stories this often. */
export const FEED_POLL_MS = 60_000;

interface HasId {
  id: string;
  category?: string;
}

/**
 * Put a fresh first page into a deck the reader is in the middle of.
 *
 * At the top of the deck (index 0) the fresh page simply replaces the old one, so
 * the newest story is the one on screen. Further down, the stories the reader has
 * not seen yet go in front and the index moves by the same amount, so the card
 * under the reader's thumb stays the same card. `category` is the active pill:
 * the index counts only the stories that pill shows.
 */
export function mergeFreshPage<T extends HasId>(
  current: T[],
  fresh: T[],
  index: number,
  category: string | null,
): { articles: T[]; index: number; added: number; replaced: boolean } {
  if (index <= 0 || current.length === 0) {
    return { articles: fresh, index: 0, added: fresh.length, replaced: true };
  }
  const seen = new Set(current.map((a) => a.id));
  const newcomers = fresh.filter((a) => !seen.has(a.id));
  const shownNew =
    category === null ? newcomers.length : newcomers.filter((a) => a.category === category).length;
  return {
    articles: [...newcomers, ...current],
    index: index + shownNew,
    added: newcomers.length,
    replaced: false,
  };
}
