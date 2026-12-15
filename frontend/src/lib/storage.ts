/* Persistence: the "collected" state per collection in localStorage, the
 * migrations that fold old key shapes onto the current ones, and the sync
 * rules that keep shared pieces and derived pieces in step across
 * collections. Ported from the original app.js.
 *
 * Storage is the single source of truth: every save writes the store before
 * anything derives from it, and reads (tab counts, reloads) go through here.
 */

import { COLLECTION_INDEX } from '../data/collections';
import { findCollection, LEGACY_COLLECTION_IDS, normalizeCollectionId } from '../data/games';
import type { CollectionIndex, PieceRef } from '../data/types';

export const STORE_PREFIX = 'zelda-tracker-collected:';
/** Progress saved by the old single-game version — it belongs to ALttP. */
const LEGACY_STORE_KEY = 'zelda-tracker-collected';
/** The last-selected collection, so a hashless visit reopens where you left. */
export const GAME_STORE_KEY = 'zelda-tracker-game';
/** Signed-in deltas waiting for the server (survives reloads; see sync.ts). */
export const SYNC_QUEUE_KEY = 'zelda-tracker-sync-queue';

function storeKey(collectionId: string): string {
  return STORE_PREFIX + collectionId;
}

/* ------------------------------------------------------------------ *
 * Migrations (run once, before the app renders — see main.tsx)       *
 * ------------------------------------------------------------------ */

/** Progress saved under the old single-game key belongs to A Link to the
 * Past's heart pieces. */
export function migrateLegacyProgress(): void {
  try {
    const legacy = localStorage.getItem(LEGACY_STORE_KEY);
    if (legacy === null) return;
    const alttp = findCollection('alttp-heartpieces');
    if (alttp && localStorage.getItem(storeKey(alttp.id)) === null) {
      localStorage.setItem(storeKey(alttp.id), legacy);
    }
    localStorage.removeItem(LEGACY_STORE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Fold stored progress, the remembered selection, and pending sync deltas
 * from the bare game ids onto the explicit "-heartpieces" ids, so nothing is
 * lost in the collection-id rename. Old keys are removed once folded; a
 * newer key already present wins. */
export function migrateCollectionIds(): void {
  try {
    for (const [legacyId, next] of Object.entries(LEGACY_COLLECTION_IDS)) {
      const oldKey = storeKey(legacyId);
      const newKey = storeKey(next);
      const old = localStorage.getItem(oldKey);
      if (old !== null && localStorage.getItem(newKey) === null) {
        localStorage.setItem(newKey, old);
      }
      localStorage.removeItem(oldKey);
    }
    const saved = localStorage.getItem(GAME_STORE_KEY);
    if (saved && LEGACY_COLLECTION_IDS[saved]) {
      localStorage.setItem(GAME_STORE_KEY, LEGACY_COLLECTION_IDS[saved]);
    }
    const queue = readQueue();
    const stale = queue.some((c) => !!LEGACY_COLLECTION_IDS[c.collection]);
    if (stale) {
      for (const c of queue) c.collection = normalizeCollectionId(c.collection);
      writeQueue(queue);
    }
  } catch {
    /* storage unavailable */
  }
}

/* ------------------------------------------------------------------ *
 * The sync queue (raw storage; the delta logic lives in sync.ts)     *
 * ------------------------------------------------------------------ */

export interface SyncDelta {
  collection: string;
  /** Wire-format (string) piece id. */
  item: string;
  collected: boolean;
}

export function readQueue(): SyncDelta[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SYNC_QUEUE_KEY) ?? 'null');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function writeQueue(queue: SyncDelta[]): void {
  try {
    if (queue.length) localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
    else localStorage.removeItem(SYNC_QUEUE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/* ------------------------------------------------------------------ *
 * Stores                                                              *
 * ------------------------------------------------------------------ */

/** Read a collection's stored ids as a raw set (no validity filtering). */
export function readStore(collectionId: string): Set<number> {
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(collectionId)) ?? 'null');
    return Array.isArray(raw) ? new Set<number>(raw) : new Set();
  } catch {
    return new Set();
  }
}

export function writeStore(collection: CollectionIndex, ids: Set<number>): void {
  try {
    localStorage.setItem(storeKey(collection.id), JSON.stringify([...ids]));
  } catch {
    /* storage unavailable (private mode etc.) */
  }
}

/** Pieces that also exist on another collection carry a "sync" reference to
 * the matching piece there. Returns the partner piece and its collection. */
export function syncPartnerOf(piece: PieceRef | null | undefined): {
  collection: CollectionIndex;
  piece: PieceRef;
} | null {
  const ref = piece?.sync;
  if (!ref) return null;
  const g = findCollection(ref.collection);
  if (!g) return null;
  const p = g.heartPieces.find((x) => x.id === ref.id);
  return p ? { collection: g, piece: p } : null;
}

/** Pieces whose collected state derives from another collection's total
 * carry a "countSync" reference; returns the referenced collection and the
 * threshold count. */
export function countSyncInfo(piece: PieceRef | null | undefined): {
  collection: CollectionIndex;
  count: number;
} | null {
  const ref = piece?.countSync;
  if (!ref) return null;
  const g = findCollection(ref.collection);
  if (!g) return null;
  return { collection: g, count: ref.count };
}

/** How many of a collection's pieces are collected, read from its store
 * (stored ids that still exist in the data). */
export function countCollectedIn(collection: CollectionIndex): number {
  const stored = readStore(collection.id);
  let n = 0;
  for (const id of stored) {
    if (collection.heartPieces.some((p) => p.id === id)) n++;
  }
  return n;
}

export function countSyncMet(piece: PieceRef): boolean {
  const info = countSyncInfo(piece);
  if (!info) return false;
  return countCollectedIn(info.collection) >= info.count;
}

/** Mirror the current collection's collected state onto every partner
 * collection it shares pieces with: each synced piece's partner id follows
 * the same collected/not-collected state. Idempotent and cheap, so it can
 * run after every save. */
export function mirrorSyncedIds(collection: CollectionIndex, want: Set<number>): void {
  const updates = new Map<string, { collection: CollectionIndex; pairs: { to: number; on: boolean }[] }>();
  for (const p of collection.heartPieces) {
    const partner = syncPartnerOf(p);
    if (!partner) continue;
    const cid = partner.collection.id;
    let entry = updates.get(cid);
    if (!entry) {
      entry = { collection: partner.collection, pairs: [] };
      updates.set(cid, entry);
    }
    entry.pairs.push({ to: partner.piece.id, on: want.has(p.id) });
  }
  for (const entry of updates.values()) {
    const store = readStore(entry.collection.id);
    for (const pair of entry.pairs) {
      if (pair.on) store.add(pair.to);
      else store.delete(pair.to);
    }
    writeStore(entry.collection, store);
  }
}

/** Mirror a just-saved collection onto the derived state of every
 * count-synced piece anywhere that points at it: collecting the 100th
 * Maiamai marks Great Spin Attack collected in the Upgrades store, and
 * falling back below the threshold clears it again. Derived pieces are
 * never hand-toggled, so the mirror only ever writes the derived value. */
export function mirrorCountSources(saved: CollectionIndex): void {
  for (const g of COLLECTION_INDEX) {
    if (g.id === saved.id) continue;
    let store: Set<number> | null = null;
    let changed = false;
    for (const p of g.heartPieces) {
      const ref = p.countSync;
      if (!ref || ref.collection !== saved.id) continue;
      if (store === null) store = readStore(g.id);
      if (countCollectedIn(saved) >= ref.count) store.add(p.id);
      else store.delete(p.id);
      changed = true;
    }
    if (changed && store) writeStore(g, store);
  }
}

/** The collected set for a collection: the stored ids that still exist,
 * plus everything the sync rules derive on top.
 *  - synced pieces inherit collected state from their partner collection so
 *    the two tabs agree even when one store predates the pairing,
 *  - count-synced pieces are collected exactly when the referenced
 *    collection has reached the threshold, and removed when it has not —
 *    however the store may have been written before the pairing existed,
 *  - pieces given by default count as collected no matter what the store
 *    holds — the store only ever carries progress the player made. */
export function loadCollected(collection: CollectionIndex): Set<number> {
  const kept = new Set<number>();
  try {
    const raw = JSON.parse(localStorage.getItem(storeKey(collection.id)) ?? 'null');
    if (Array.isArray(raw)) {
      // keep only ids that exist, drop anything stale
      for (const id of raw) {
        if (collection.heartPieces.some((p) => p.id === id)) kept.add(id);
      }
    }
  } catch {
    /* corrupted storage — start fresh */
  }
  for (const p of collection.heartPieces) {
    const partner = syncPartnerOf(p);
    if (!partner || kept.has(p.id)) continue;
    if (readStore(partner.collection.id).has(partner.piece.id)) kept.add(p.id);
  }
  for (const p of collection.heartPieces) {
    if (!p.countSync) continue;
    if (countSyncMet(p)) kept.add(p.id);
    else kept.delete(p.id);
  }
  for (const id of collection.defaultIds ?? []) kept.add(id);
  return kept;
}

/* ------------------------------------------------------------------ *
 * Remembered selection                                                *
 * ------------------------------------------------------------------ */

export function rememberGame(collectionId: string): void {
  try {
    localStorage.setItem(GAME_STORE_KEY, collectionId);
  } catch {
    /* ignore */
  }
}

export function rememberedGame(): string | null {
  try {
    return localStorage.getItem(GAME_STORE_KEY);
  } catch {
    return null;
  }
}