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
