/* Bidirectional bridge between the Link's Awakening map's marker completions
 * and the two generated collections that track the same collectibles: heart
 * pieces (la-heartpieces, 32 pieces) and secret seashells (la-shells, 50
 * pieces).
 *
 * The two sides keep their state in different places. The map stores raw
 * marker ids (Heart01..Heart32, Shell01..Shell50 — the pins.json ids) in its
 * guest store (maps-la-completion) and its account rows under the "la-map"
 * progress collection; the collections store numeric piece ids in their own
 * stores and account rows under their own collection ids. This module maps
 * ids between the two and mirrors every completion action across, so the map
 * and the collection tabs never drift apart.
 *
 * Mirroring rules (the tracker's own storage/sync rules, extended):
 *  - the device's local stores are always mirrored, signed in or not;
 *  - account deltas are queued only when signed in — queueDelta parks them
 *    for the flush, and guests keep their progress on the device exactly as
 *    the collection tracker does, riding the existing sign-in
 *    reconciliation instead of duplicating it;
 *  - the map's guest store is written only for guests: signed in, the
 *    account's la-map rows carry the state, and writing the device store
 *    too would trip the map's reconciliation dialog on its next open.
 *
 * The map side hooks WikiConnector's user-action choke-points (complete /
 * uncomplete / clearCompletion — see map/la.ts); the tracker side hooks
 * App's save flow. Restore paths and reconciliation dialogs deliberately do
 * not mirror: they re-apply data the visitor already chose, and mirroring
 * them would re-push progress the visitor may have just deleted.
 */

import { LA_MAP_COLLECTION_ID, findCollection } from '../data/games';
import { LocalStorage } from '../map/common/LocalStorage';
import type { CollectionIndex } from '../data/types';
import { flushQueue, isSignedIn, queueDelta } from './sync';
import { readStore, writeStore } from './storage';

const HEARTPIECES_ID = 'la-heartpieces';
const SHELLS_ID = 'la-shells';
/* The map's directory name — its guest completion store lives under
 * maps-la-completion (map/common/LocalStorage.ts). */
const MAP_DIRECTORY = 'la';

/** Window event fired after a map-side mirror writes a collection store.
 * The visitor is on the map tab when that happens — no save runs there — so
 * App listens and bumps its save tick to recompute the header's tab counts. */
export const LA_MAP_SYNC_EVENT = 'zelda-la-map-sync';

/* The marker id shapes pins.json uses for the two collections' pins: a word
 * prefix plus a two-digit, zero-padded piece number. */
const MARKER_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/^Heart(\d{2})$/, HEARTPIECES_ID],
  [/^Shell(\d{2})$/, SHELLS_ID],
];

/** The collection piece a map marker id stands for, or null when the marker
 * is not one of the two collections' pins (shops, dungeons, warp points,
 * ...). The piece must exist in the collection's data, so a renamed or
 * regenerated marker id can never write a store id the tracker would drop. */
export function pieceForMarker(
  markerId: string,
): { collection: CollectionIndex; pieceId: number } | null {
  for (const [pattern, collectionId] of MARKER_PATTERNS) {
    const match = pattern.exec(markerId);
    if (!match) continue;
    const collection = findCollection(collectionId);
    const pieceId = Number(match[1]);
    if (collection && collection.heartPieces.some((p) => p.id === pieceId)) {
      return { collection, pieceId };
    }
  }
  return null;
}

/** The marker id a piece of one of the two LA collections carries on the
 * map: two-digit zero-padded, matching pins.json. Only called for the LA
 * collections with ids their data validates. */
function markerIdFor(collectionId: string, pieceId: number): string {
  const prefix = collectionId === HEARTPIECES_ID ? 'Heart' : 'Shell';
  return `${prefix}${String(pieceId).padStart(2, '0')}`;
}

/** Tell the header (App) that a collection store changed outside a save, so
 * its tab counts recompute. */
function announceMirror(): void {
  window.dispatchEvent(new CustomEvent(LA_MAP_SYNC_EVENT));
}

/**
 * Mirror one map marker completion onto the collection that tracks it: the
 * piece joins (or leaves) the collection's store, and signed in, its account
 * row follows. Markers with no collection counterpart are ignored — the map
 * carries shops, dungeons, and warp points that no collection counts.
 */
export function mirrorMapCompletion(markerId: string, on: boolean): void {
  const mapped = pieceForMarker(markerId);
  if (!mapped) return;

  const store = readStore(mapped.collection.id);
  if (on) store.add(mapped.pieceId);
  else store.delete(mapped.pieceId);
  writeStore(mapped.collection, store);

  if (isSignedIn()) {
    queueDelta(mapped.collection.id, String(mapped.pieceId), on);
    flushQueue();
  }
  announceMirror();
}

/**
 * Mirror the map's "clear completion data" onto both collections: every
 * mapped piece drops out of its store, and signed in, its account row goes
 * too. `markers` is what the clear removed — the device's own completions
 * plus the account's rows when the connector could read them. Markers with
 * no collection counterpart are ignored.
 */
export function mirrorMapClear(markers: string[]): void {
  const stores = new Map<string, Set<number>>();
  let queued = false;
  for (const markerId of markers) {
    const mapped = pieceForMarker(markerId);
    if (!mapped) continue;
    let store = stores.get(mapped.collection.id);
    if (!store) {
      store = readStore(mapped.collection.id);
      stores.set(mapped.collection.id, store);
    }
    store.delete(mapped.pieceId);
    if (isSignedIn()) {
      queueDelta(mapped.collection.id, String(mapped.pieceId), false);
      queued = true;
    }
  }
  if (stores.size === 0) return;
  for (const [collectionId, store] of stores) {
    const collection = findCollection(collectionId);
    if (collection) writeStore(collection, store);
  }
  if (queued) flushQueue();
  announceMirror();
}

/**
 * Mirror a saved LA collection onto the map's completion state. `prev` is
 * the stored set before the save overwrote it — the diff basis for both
 * directions: only the pieces that actually changed become marker deltas.
 * Signed in, the changes ride as la-map account deltas; guests get the map's
 * device store written directly (the map reads it on open), and the account
 * stays out of it — writing the device store while signed in would trip the
 * map's reconciliation dialog on its next open. Any other collection is a
 * no-op.
 */
export function mirrorCollectionSave(
  collection: CollectionIndex,
  next: Set<number>,
  prev: Set<number>,
): void {
  if (collection.id !== HEARTPIECES_ID && collection.id !== SHELLS_ID) return;

  // Only the collection's own piece ids map; stale stored ids never become
  // marker ids.
  const valid = new Set(collection.heartPieces.map((p) => p.id));
  const markersOf = (ids: Set<number>): Set<string> => {
    const out = new Set<string>();
    for (const id of ids) {
      if (valid.has(id)) out.add(markerIdFor(collection.id, id));
    }
    return out;
  };
  const nextMarkers = markersOf(next);
  const prevMarkers = markersOf(prev);

  const added = [...nextMarkers].filter((m) => !prevMarkers.has(m));
  const removed = [...prevMarkers].filter((m) => !nextMarkers.has(m));
  if (added.length === 0 && removed.length === 0) return;

  if (isSignedIn()) {
    for (const marker of added) queueDelta(LA_MAP_COLLECTION_ID, marker, true);
    for (const marker of removed) queueDelta(LA_MAP_COLLECTION_ID, marker, false);
    flushQueue();
    return;
  }

  // Guest: the map's device store is the mirror. Un-completed markers are
  // written false (not deleted), matching the engine's own uncomplete.
  const store = LocalStorage.getStore(MAP_DIRECTORY, 'completion');
  for (const marker of added) store.setItem(marker, true);
  for (const marker of removed) store.setItem(marker, false);
}
