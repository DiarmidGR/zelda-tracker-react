/* Live map-progress bridge.
 *
 * The map engine (the lazy src/map/ chunk) counts completed markers as the
 * visitor works through a map; the site header (main bundle) shows those
 * counts as live counters in the band. The two live in different bundles, so
 * they talk through a window CustomEvent rather than a shared import — the
 * engine publishes a snapshot of every counter's collected/total, and the
 * header subscribes and repaints. A window event is the channel that survives
 * the chunk boundary regardless of how the bundler splits this module, and it
 * keeps this file free of leaflet and React so it stays cheap to carry on
 * either side. */

/** One counter's live counts, as published by the map engine. */
export interface MapCounterCounts {
  collected: number;
  total: number;
}

/** A published snapshot: counter id -> counts. A counter absent from the
 * snapshot has not loaded its markers yet — the header shows it as pending. */
export type MapProgressSnapshot = Record<string, MapCounterCounts>;

const PROGRESS_EVENT = 'zelda-map-progress';

/* The most recent snapshot published this page load. An event reaches only
 * the subscribers present when it fires, but the header's counter boxes mount
 * when their game is selected — often after the hover warm-up (map/preload.ts)
 * or the map engine has already published. Keeping the latest here lets a new
 * subscriber start from the current counts instead of sitting on the pending
 * em dash until the next publish. */
let latest: MapProgressSnapshot | null = null;

/** Publish a snapshot of the map's counter counts. The engine calls this
 * whenever its counts change — a marker completes, a saved set is restored,
 * or a clear wipes them. The snapshot is also kept as the latest one, so a
 * subscriber arriving later starts from it. */
export function publishMapProgress(snapshot: MapProgressSnapshot): void {
  latest = snapshot;
  window.dispatchEvent(
    new CustomEvent<MapProgressSnapshot>(PROGRESS_EVENT, { detail: snapshot })
  );
}

/** Whether a counter snapshot has been published this page load. The hover
 * preview (preload.ts) checks this before publishing: once the map engine has
 * published — it restores completions and reconciles them with the account,
 * which the preview cannot know — the engine is authoritative and the preview
 * must not clobber it. */
export function hasPublishedMapProgress(): boolean {
  return latest != null;
}

/** Subscribe to the map's counter snapshots; returns an unsubscribe
 * function. The callback fires immediately with the latest snapshot published
 * so far (if any), and on every publish made after subscribing. */
export function subscribeMapProgress(
  onSnapshot: (snapshot: MapProgressSnapshot) => void
): () => void {
  const handler = (event: Event) => {
    onSnapshot((event as CustomEvent<MapProgressSnapshot>).detail);
  };
  window.addEventListener(PROGRESS_EVENT, handler);
  if (latest) onSnapshot(latest);
  return () => {
    window.removeEventListener(PROGRESS_EVENT, handler);
  };
}
