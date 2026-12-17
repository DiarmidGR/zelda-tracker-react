/* Unit tests for the progress pipeline: the localStorage stores and their
 * migrations, the sync/count-sync mirror rules, and the account-sync queue
 * and reconciliation. These are the trickiest pure-ish functions in the app
 * (they write through localStorage and derive state across collections), so
 * they are pinned here rather than verified by hand each change. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLocalStorage, installLocalStorage } from '../../test/localstorage';
import { COLLECTION_INDEX } from '../data/collections';
import { findCollection, LEGACY_COLLECTION_IDS } from '../data/games';
import type { CollectionIndex, PieceRef } from '../data/types';
import {
  countCollectedIn,
  GAME_STORE_KEY,
  loadCollected,
  mirrorCountSources,
  mirrorSyncedIds,
  migrateCollectionIds,
  migrateLegacyProgress,
  readQueue,
  readStore,
  STORE_PREFIX,
  SYNC_QUEUE_KEY,
  writeStore,
} from './storage';

installLocalStorage();

/* ---------------------------------------------------------------- *
 * Fixtures derived from the real generated data, so the tests stay
 * valid if the data is regenerated (they fail loudly if a shape
 * disappears, which is itself worth knowing).
 * ---------------------------------------------------------------- */

function findCountSync(): {
  owner: CollectionIndex;
  piece: PieceRef;
  source: CollectionIndex;
  count: number;
} {
  for (const owner of COLLECTION_INDEX) {
    for (const piece of owner.heartPieces) {
      const ref = piece.countSync;
      if (!ref) continue;
      const source = COLLECTION_INDEX.find((c) => c.id === ref.collection);
      if (source) return { owner, piece, source, count: ref.count };
    }
  }
  throw new Error('fixture: the data has no count-synced piece');
}

function findSyncedPair(): {
  owner: CollectionIndex;
  piece: PieceRef;
  partnerCollection: CollectionIndex;
  partnerPiece: PieceRef;
} {
  for (const owner of COLLECTION_INDEX) {
    for (const piece of owner.heartPieces) {
      const ref = piece.sync;
      if (!ref) continue;
      const partnerCollection = COLLECTION_INDEX.find((c) => c.id === ref.collection);
      const partnerPiece = partnerCollection?.heartPieces.find((p) => p.id === ref.id);
      if (partnerCollection && partnerPiece) {
        return { owner, piece, partnerCollection, partnerPiece };
      }
    }
  }
  throw new Error('fixture: the data has no synced pair');
}

function findWithDefaults(): CollectionIndex {
  const g = COLLECTION_INDEX.find((c) => c.defaultIds && c.defaultIds.length > 0);
  if (!g) throw new Error('fixture: no collection carries defaultIds');
  return g;
}

function firstIds(g: CollectionIndex, n: number): Set<number> {
  return new Set(g.heartPieces.slice(0, n).map((p) => p.id));
}

beforeEach(() => {
  clearLocalStorage();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/* ---------------------------------------------------------------- *
 * Stores and counts
 * ---------------------------------------------------------------- */

describe('stores', () => {
  it('round-trips a collected set under its own key', () => {
    const g = COLLECTION_INDEX[0];
    writeStore(g, new Set([1, 2, 3]));
    expect(readStore(g.id)).toEqual(new Set([1, 2, 3]));
  });

  it('countCollectedIn counts only ids the collection still has', () => {
    const g = COLLECTION_INDEX[0];
    writeStore(g, new Set([g.heartPieces[0].id, 999999]));
    expect(countCollectedIn(g)).toBe(1);
  });
});

/* ---------------------------------------------------------------- *
 * Migrations
 * ---------------------------------------------------------------- */

describe('migrations', () => {
  it('folds the old single-game key into ALttP hearts', () => {
    const alttp = findCollection('alttp-heartpieces');
    expect(alttp).toBeTruthy();
    localStorage.setItem('zelda-tracker-collected', JSON.stringify([1, 2]));
    migrateLegacyProgress();
    expect(readStore(alttp!.id)).toEqual(new Set([1, 2]));
    expect(localStorage.getItem('zelda-tracker-collected')).toBeNull();
  });

  it('lets a newer explicit save win over the legacy key', () => {
    const alttp = findCollection('alttp-heartpieces')!;
    localStorage.setItem('zelda-tracker-collected', JSON.stringify([1, 2]));
    writeStore(alttp, new Set([7]));
    migrateLegacyProgress();
    expect(readStore(alttp.id)).toEqual(new Set([7]));
  });

  it('folds bare game ids onto explicit ones in stores, the remembered game, and the queue', () => {
    const [legacyId, nextId] = Object.entries(LEGACY_COLLECTION_IDS)[0];
    localStorage.setItem(STORE_PREFIX + legacyId, JSON.stringify([5]));
    localStorage.setItem(GAME_STORE_KEY, legacyId);
    localStorage.setItem(
      SYNC_QUEUE_KEY,
      JSON.stringify([{ collection: legacyId, item: '5', collected: true }]),
    );
    migrateCollectionIds();
    expect(readStore(nextId)).toEqual(new Set([5]));
    expect(localStorage.getItem(STORE_PREFIX + legacyId)).toBeNull();
    expect(localStorage.getItem(GAME_STORE_KEY)).toBe(nextId);
    expect(readQueue().map((d) => d.collection)).toEqual([nextId]);
  });
});

/* ---------------------------------------------------------------- *
 * loadCollected: the derived view of a store
 * ---------------------------------------------------------------- */

describe('loadCollected', () => {
  it('drops stale ids and keeps the given-by-default pieces', () => {
    const g = findWithDefaults();
    writeStore(g, new Set([g.heartPieces[0].id, 999999]));
    const loaded = loadCollected(g);
    expect(loaded.has(g.heartPieces[0].id)).toBe(true);
    expect(loaded.has(999999)).toBe(false);
    for (const id of g.defaultIds!) expect(loaded.has(id)).toBe(true);
  });

  it('inherits a synced piece from its partner collection', () => {
    const { owner, piece, partnerCollection, partnerPiece } = findSyncedPair();
    writeStore(partnerCollection, new Set([partnerPiece.id]));
    expect(loadCollected(owner).has(piece.id)).toBe(true);
  });

  it('derives count-synced pieces from the source total, both ways', () => {
    const { owner, piece, source, count } = findCountSync();
    writeStore(source, firstIds(source, count));
    expect(loadCollected(owner).has(piece.id)).toBe(true);
    writeStore(source, firstIds(source, count - 1));
    expect(loadCollected(owner).has(piece.id)).toBe(false);
  });
});

/* ---------------------------------------------------------------- *
 * Mirrors: saves write derived stores
 * ---------------------------------------------------------------- */

describe('mirrors', () => {
  it('mirrorSyncedIds carries a toggle onto the partner store', () => {
    const { owner, piece, partnerCollection, partnerPiece } = findSyncedPair();
    mirrorSyncedIds(owner, new Set([piece.id]));
    expect(readStore(partnerCollection.id).has(partnerPiece.id)).toBe(true);
    mirrorSyncedIds(owner, new Set());
    expect(readStore(partnerCollection.id).has(partnerPiece.id)).toBe(false);
  });

  it('mirrorCountSources writes the derived store when the threshold is crossed', () => {
    const { owner, piece, source, count } = findCountSync();
    writeStore(source, firstIds(source, count));
    mirrorCountSources(source);
    expect(readStore(owner.id).has(piece.id)).toBe(true);
    writeStore(source, new Set());
    mirrorCountSources(source);
    expect(readStore(owner.id).has(piece.id)).toBe(false);
  });
});

/* ---------------------------------------------------------------- *
 * Account sync: the delta queue and the reconciliation pull
 * ---------------------------------------------------------------- */

/* Fresh module state per test: sync.ts keeps signedIn/lastSynced at module
 * scope, so each case re-imports it after resetModules(). */
function freshSync(): Promise<typeof import('./sync')> {
  vi.resetModules();
  return import('./sync');
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/* Stub fetch for the two endpoints sync uses: GET pulls the server's
 * progress, POST receives the queued deltas (recorded for assertions). */
function stubProgressFetch(progress: Record<string, unknown>): { changes: unknown[] }[] {
  const posts: { changes: unknown[] }[] = [];
  const fetchStub: FetchLike = (_url, init) => {
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)));
      return Promise.resolve(new Response('{}', { status: 200 }));
    }
    return Promise.resolve(new Response(JSON.stringify({ progress }), { status: 200 }));
  };
  vi.stubGlobal('fetch', fetchStub);
  return posts;
}

describe('sync queue', () => {
  it('queueDelta supersedes a pending delta for the same item', async () => {
    const { queueDelta } = await freshSync();
    queueDelta('col-a', '7', true);
    queueDelta('col-a', '7', false);
    queueDelta('col-b', '9', true);
    expect(readQueue()).toEqual([
      { collection: 'col-a', item: '7', collected: false },
      { collection: 'col-b', item: '9', collected: true },
    ]);
  });
});

describe('startSync reconciliation', () => {
  it('lets the server win and repaints', async () => {
    const g = COLLECTION_INDEX.find((c) => c.heartPieces.length > 2)!;
    writeStore(g, new Set([g.heartPieces[2].id])); // differs from what the server holds
    const { startSync } = await freshSync();
    stubProgressFetch({ [g.id]: [String(g.heartPieces[0].id), String(g.heartPieces[1].id)] });
    let reconciled = false;
    startSync(() => {
      reconciled = true;
    });
    await vi.waitFor(() =>
      expect(readStore(g.id)).toEqual(firstIds(g, 2)),
    );
    expect(reconciled).toBe(true);
  });

  it('uploads guest progress into a collection the account never touched', async () => {
    const g = COLLECTION_INDEX.find((c) => c.heartPieces.length > 2)!;
    writeStore(g, firstIds(g, 2));
    const { startSync } = await freshSync();
    const posts = stubProgressFetch({}); // empty server: every row untouched
    startSync(() => {});
    await vi.waitFor(() => expect(posts.length).toBeGreaterThan(0));
    const changes = posts[0].changes as { collection: string; item: string; collected: boolean }[];
    expect(
      changes.some(
        (c) => c.collection === g.id && c.item === String(g.heartPieces[0].id) && c.collected,
      ),
    ).toBe(true);
  });
});