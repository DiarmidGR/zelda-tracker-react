/* Hover warm-up for a generated game's first category page.
 *
 * Clicking a game tab lands on that game's first collection, and the grid
 * paints every piece's artwork with a lazy <img>. Hovering the tab fires the
 * same image fetches here, so the browser's HTTP cache holds them by the time
 * the tab is clicked and the grid's <img> loads are served from cache instead
 * of the network — the category page opens instantly.
 *
 * The image URLs live in the game's lazy content chunk, so the chunk is loaded
 * first (which also warms the chunk itself, the same job preloadGame does).
 * Fire-and-forget and run at most once per game per page load; failures are
 * silent — the grid's on-demand <img> loads will simply retry. */
import { loadGame } from './content/loaders';

/* Games already warmed this page load. Hovering the same tab again is a no-op;
 * the images are in the HTTP cache by then anyway. */
const warmed = new Set<string>();

/** Warm a game's first collection's artwork so its category page opens from
 * cache. Safe to call repeatedly; each game warms at most once per page load.
 * Failures are silent (the grid's own image loads retry). */
export function preloadFirstCollection(gameId: string): void {
  if (warmed.has(gameId)) return;
  warmed.add(gameId);

  loadGame(gameId)
    .then((collections) => {
      const first = collections[0];
      if (!first) return;
      /* De-dupe: several pieces can share one artwork file. fetch() is the warm
       * — same-origin, so it lands in the same HTTP cache the grid's <img>
       * reads from (the images are served cacheable; see vite.config.ts and the
       * backend's static config). */
      const urls = new Set<string>();
      for (const piece of first.heartPieces) urls.add(piece.image);
      for (const url of urls) fetch(url).catch(() => {});
    })
    .catch(() => {});
}