/* Account sync.
 *
 * When a visitor is signed in, the server holds their collection and
 * localStorage becomes a cache of it. The rules (ported from app.js):
 *  - on load the server's state wins, except for collections the account
 *    has never touched, where guest progress uploads instead of being
 *    overwritten
 *  - every local change is queued as a per-item delta and flushed
 *    immediately; unsent deltas survive reloads in SYNC_QUEUE_KEY, so
 *    offline edits are never lost
 *  - lastSynced records what the client believes the server holds, so diffs
 *    only ever queue real changes
 *
 * Without a backend (static preview) every fetch fails quietly and the local
 * cache stands — the same guest path the original ships.
 */

import { COLLECTION_INDEX } from '../data/collections';
import { LEGACY_COLLECTION_IDS } from '../data/games';
import { readQueue, readStore, writeQueue, writeStore } from './storage';

let signedIn = false;
/** Collection id -> set of string item ids believed to be on the server. */
let lastSynced: Map<string, Set<string>> | null = null;
let flushInFlight = false;

/** Whether the session has been confirmed (startSync ran). The Link's
 * Awakening map bridge (la-map-sync.ts) asks this to pick between queueing
 * account deltas and mirroring the device's local stores. */
export function isSignedIn(): boolean {
  return signedIn;
}

/** Queue one delta, superseding any pending delta for the same item — the
 * visitor's latest intent wins — and record it in lastSynced so the next
 * diff won't queue it again. */
export function queueDelta(collectionId: string, itemId: string, on: boolean): void {
  const queue = readQueue().filter(
    (c) => !(c.collection === collectionId && c.item === itemId),
  );
  queue.push({ collection: collectionId, item: itemId, collected: on });
  writeQueue(queue);
  if (lastSynced) {
    let set = lastSynced.get(collectionId);
    if (!set) {
      set = new Set();
      lastSynced.set(collectionId, set);
    }
    if (on) set.add(itemId);
    else set.delete(itemId);
  }
}

/** Send the queued deltas. On success the sent deltas leave the queue; on
 * failure it stays and retries on the next change or page load. The queue has
 * two producers — collection saves (queueSyncDiff) and the map's marker
 * completions (WikiConnector) — and they flush together in one batch. */
export function flushQueue(): void {
  if (!signedIn || flushInFlight) return;
  const queue = readQueue();
  if (!queue.length) return;
  flushInFlight = true;
  let failed = false;
  fetch('/api/progress', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes: queue }),
  })
    .then((res) => {
      if (!res.ok) throw new Error(`sync rejected: ${res.status}`);
      /* Drop only the deltas this POST actually sent — keyed by collection,
       * item, and value, so a superseding delta queued for the same item
       * while the request was in flight survives (and a queued delta that
       * happens to repeat a sent value is safe to drop: the server holds it
       * already). Wiping the whole queue here would silently lose anything
       * queued mid-flight: queueDelta has already recorded it in lastSynced,
       * so no later diff would ever re-send it. */
      const sent = new Set(queue.map((d) => `${d.collection}:${d.item}:${d.collected}`));
      writeQueue(readQueue().filter((d) => !sent.has(`${d.collection}:${d.item}:${d.collected}`)));
    })
    .catch(() => {
      /* offline or rejected — the queue stands and retries later */
      failed = true;
    })
    .finally(() => {
      flushInFlight = false;
      /* A successful flush sends whatever was queued mid-flight right away;
       * a failed one does not retry immediately (the next change or page
       * load will), so an offline client cannot spin on failed requests. */
      if (!failed && signedIn && readQueue().length) flushQueue();
    });
}

/** Diff every collection's local store against what the client believes the
 * server holds, queueing the differences. Runs after every save, so the
 * mirrored partner collections (ALttP upgrades <-> items) are covered too. */
export function queueSyncDiff(): void {
  if (!signedIn || !lastSynced) return;
  for (const g of COLLECTION_INDEX) {
    const now = new Set<string>();
    readStore(g.id).forEach((id) => now.add(String(id)));
    const before = lastSynced.get(g.id) ?? new Set<string>();
    now.forEach((id) => {
      if (!before.has(id)) queueDelta(g.id, id, true);
    });
    before.forEach((id) => {
      if (!now.has(id)) queueDelta(g.id, id, false);
    });
  }
}

/** Wire-format ids are strings; the local stores carry the piece ids as the
 * data declares them (numbers). Convert back for storage, dropping anything
 * that doesn't belong to the collection. */
function toNativeIds(collectionId: string, stringSet: Set<string>): Set<number> {
  const g = COLLECTION_INDEX.find((c) => c.id === collectionId);
  const byString = new Map<string, number>();
  g?.heartPieces.forEach((p) => byString.set(String(p.id), p.id));
  const out = new Set<number>();
  stringSet.forEach((s) => {
    const native = byString.get(s);
    if (native !== undefined) out.add(native);
  });
  return out;
}

/** One-time reconciliation when the session is confirmed: pull the server's
 * state, apply it over the browser's cache, and upload guest progress into
 * collections the account has never touched. `onReconciled` re-reads the
 * current collection when the stores changed underneath the UI. */
export function startSync(onReconciled: () => void): void {
  signedIn = true;
  // Baseline: what the visitor sees locally is what we believe the server
  // holds until the pull says otherwise — keeps edits made while the pull
  // is in flight diffable instead of lost.
  lastSynced = new Map();
  for (const g of COLLECTION_INDEX) {
    const set = new Set<string>();
    readStore(g.id).forEach((id) => set.add(String(id)));
    lastSynced.set(g.id, set);
  }

  fetch('/api/progress')
    .then((res) => {
      if (!res.ok) throw new Error(`progress pull failed: ${res.status}`);
      return res.json();
    })
    .then((data: { progress?: Record<string, unknown> }) => {
      const server =
        data && data.progress && typeof data.progress === 'object' ? data.progress : {};
      // Rows saved before the collection-id rename carry the bare game ids;
      // fold them onto the explicit ones so server progress survives.
      const folded: Record<string, unknown> = { ...server };
      for (const k of Object.keys(server)) {
        const next = LEGACY_COLLECTION_IDS[k];
        if (next && folded[next] === undefined) folded[next] = server[k];
      }
      const queue = readQueue();
      let changed = false;

      for (const g of COLLECTION_INDEX) {
        const serverSet = new Set(
          Array.isArray(folded[g.id]) ? (folded[g.id] as unknown[]).map(String) : [],
        );
        // Deltas the queue still holds are the visitor's most recent intent —
        // they land on top of the server's state.
        const believed = new Set(serverSet);
        queue.forEach((c) => {
          if (c.collection !== g.id) return;
          if (c.collected) believed.add(c.item);
          else believed.delete(c.item);
        });
        lastSynced!.set(g.id, believed);

        const local = readStore(g.id);
        if (serverSet.size === 0 && local.size > 0) {
          // The account has never touched this collection: guest progress
          // uploads instead of being overwritten.
          local.forEach((id) => queueDelta(g.id, String(id), true));
          continue;
        }
        const localStr = new Set<string>();
        local.forEach((id) => localStr.add(String(id)));
        let differs = localStr.size !== believed.size;
        if (!differs) {
          localStr.forEach((id) => {
            if (!believed.has(id)) differs = true;
          });
        }
        if (differs) {
          writeStore(g, toNativeIds(g.id, believed));
          changed = true;
        }
      }

      if (changed) onReconciled();
      flushQueue();
    })
    .catch(() => {
      /* offline: the local cache stands; the queue retries later */
    });
}