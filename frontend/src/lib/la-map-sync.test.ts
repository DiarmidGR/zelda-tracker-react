/* Unit tests for the Link's Awakening map <-> collections bridge: the
 * marker-id mapping, both mirror directions, and the guest/signed-in split
 * the bridge owes the tracker's storage and sync rules. The map engine
 * itself is not exercised here — WikiConnector's choke-points are pinned by
 * their call sites (map/la.ts wires them), and this module is the pure logic
 * they share. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearLocalStorage, installLocalStorage } from '../../test/localstorage';
import { COLLECTION_INDEX } from '../data/collections';
import { findCollection } from '../data/games';

installLocalStorage();

afterEach(() => {
  clearLocalStorage();
  vi.unstubAllGlobals();
});

/* Fresh module instances per test: sync.ts holds signedIn/lastSynced at
 * module scope and map/common/LocalStorage caches its instances statically,
 * so each case re-imports the bridge together with its dependencies after a
 * registry reset — the bridge then shares the fresh sync and storage
 * modules with the test. */
async function freshBridge() {
  vi.resetModules();
  const bridge = await import('./la-map-sync');
  const sync = await import('./sync');
  const storage = await import('./storage');
  const mapStorage = await import('../map/common/LocalStorage');
  return { bridge, sync, storage, mapStorage };
}

/* The bridge announces mirror writes with a window CustomEvent (App listens
 * and recomputes the header's tab counts); the node environment has no
 * window, so give it an EventTarget-backed stand-in and hand back the target
 * so tests can count the announcements. */
function installWindow(): EventTarget {
  const target = new EventTarget();
  vi.stubGlobal('window', {
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    dispatchEvent: target.dispatchEvent.bind(target),
  });
  return target;
}

/* Count the bridge's mirror announcements from here on. */
function countMirrors(target: EventTarget, eventName: string): { count: () => number } {
  let count = 0;
  target.addEventListener(eventName, () => count++);
  return { count: () => count };
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

/* Stub fetch for the two endpoints sync uses: GET pulls the server's
 * progress, POST receives the queued deltas (recorded, unwrapped, for
 * assertions — same shape as the flush-lifecycle stub in progress.test.ts). */
function stubProgressFetch(
  progress: Record<string, unknown>,
): { collection: string; item: string; collected: boolean }[][] {
  const posts: { collection: string; item: string; collected: boolean }[][] = [];
  const fetchStub: FetchLike = (_url, init) => {
    if (init?.method === 'POST') {
      posts.push(JSON.parse(String(init.body)).changes);
      return Promise.resolve(new Response('{}', { status: 200 }));
    }
    return Promise.resolve(new Response(JSON.stringify({ progress }), { status: 200 }));
  };
  vi.stubGlobal('fetch', fetchStub);
  return posts;
}

describe('pieceForMarker', () => {
  it('maps heart-piece markers onto la-heartpieces piece ids', async () => {
    const { bridge } = await freshBridge();
    const first = bridge.pieceForMarker('Heart01');
    expect(first?.collection.id).toBe('la-heartpieces');
    expect(first?.pieceId).toBe(1);
    const fifth = bridge.pieceForMarker('Heart05');
    expect(fifth?.collection.id).toBe('la-heartpieces');
    expect(fifth?.pieceId).toBe(5); // zero-padded marker id, bare piece number
    expect(bridge.pieceForMarker('Heart32')?.pieceId).toBe(32);
  });

  it('maps seashell markers onto la-shells piece ids', async () => {
    const { bridge } = await freshBridge();
    expect(bridge.pieceForMarker('Shell01')?.collection.id).toBe('la-shells');
    expect(bridge.pieceForMarker('Shell01')?.pieceId).toBe(1);
    expect(bridge.pieceForMarker('Shell50')?.pieceId).toBe(50);
  });

  it('rejects markers no collection tracks', async () => {
    const { bridge } = await freshBridge();
    for (const id of ['Tail Cave', "Witch's Hut", 'Warp01', 'Phone1', 'Mabe Village']) {
      expect(bridge.pieceForMarker(id)).toBeNull();
    }
  });

  it('rejects malformed or out-of-range marker ids', async () => {
    const { bridge } = await freshBridge();
    // wrong case, one digit, three digits, and numbers with no piece
    for (const id of [
      'heart01', 'Heart1', 'Heart007', 'Heart00', 'Heart33', 'Shell00', 'Shell51',
    ]) {
      expect(bridge.pieceForMarker(id)).toBeNull();
    }
  });

  it('covers every Heart/Shell pin in the map data exactly once', async () => {
    const { bridge } = await freshBridge();
    /* The pins file the marker-id shapes must cover, read through vite's
     * glob so the test needs no node APIs — the app tsconfig carries only
     * vite/client types. */
    const pinsModules = import.meta.glob('../../public/la/markers/pins.json', {
      eager: true,
    }) as Record<string, { default: unknown }>;
    const pins = Object.values(pinsModules)[0].default as {
      layers?: { markers?: { id?: string }[] }[];
    }[];
    const ids: string[] = [];
    for (const category of pins) {
      for (const layer of category.layers ?? []) {
        for (const marker of layer.markers ?? []) {
          if (marker.id) ids.push(marker.id);
        }
      }
    }
    const heartIds = ids.filter((id) => /^Heart\d{2}$/.test(id));
    const shellIds = ids.filter((id) => /^Shell\d{2}$/.test(id));
    expect(heartIds).toHaveLength(findCollection('la-heartpieces')!.heartPieces.length);
    expect(shellIds).toHaveLength(findCollection('la-shells')!.heartPieces.length);

    const seen = new Set<string>();
    for (const id of [...heartIds, ...shellIds]) {
      const mapped = bridge.pieceForMarker(id);
      expect(mapped, id).not.toBeNull();
      const key = `${mapped!.collection.id}:${mapped!.pieceId}`;
      expect(seen.has(key), key).toBe(false); // every piece claimed once
      seen.add(key);
    }
    // and every piece of both collections is claimed by some pin
    for (const collectionId of ['la-heartpieces', 'la-shells']) {
      for (const piece of findCollection(collectionId)!.heartPieces) {
        expect(seen.has(`${collectionId}:${piece.id}`), `${collectionId}:${piece.id}`).toBe(
          true,
        );
      }
    }
  });
});
describe('map -> collections mirror', () => {
  it('adds the mapped piece to its collection store (guest)', async () => {
    const { bridge, storage } = await freshBridge();
    const target = installWindow();
    const mirrors = countMirrors(target, bridge.LA_MAP_SYNC_EVENT);

    bridge.mirrorMapCompletion('Heart07', true);

    expect(storage.readStore('la-heartpieces')).toEqual(new Set([7]));
    expect(storage.readStore('la-shells')).toEqual(new Set());
    // guests keep their progress on the device: nothing is queued
    expect(storage.readQueue()).toEqual([]);
    expect(mirrors.count()).toBe(1);
  });

  it('adds seashell completions to la-shells (guest)', async () => {
    const { bridge, storage } = await freshBridge();
    installWindow();
    bridge.mirrorMapCompletion('Shell50', true);
    expect(storage.readStore('la-shells')).toEqual(new Set([50]));
  });

  it('removes the piece on un-completion (guest)', async () => {
    const { bridge, storage } = await freshBridge();
    installWindow();
    storage.writeStore(findCollection('la-heartpieces')!, new Set([7]));
    bridge.mirrorMapCompletion('Heart07', false);
    expect(storage.readStore('la-heartpieces')).toEqual(new Set());
  });

  it('ignores markers no collection tracks', async () => {
    const { bridge, storage } = await freshBridge();
    const target = installWindow();
    const mirrors = countMirrors(target, bridge.LA_MAP_SYNC_EVENT);
    bridge.mirrorMapCompletion('Tail Cave', true);
    expect(storage.readStore('la-heartpieces')).toEqual(new Set());
    expect(storage.readQueue()).toEqual([]);
    expect(mirrors.count()).toBe(0);
  });

  it('mirrors the local store and queues the account delta (signed in)', async () => {
    const { bridge, sync, storage } = await freshBridge();
    installWindow();
    const posts = stubProgressFetch({});
    sync.startSync(() => {});

    bridge.mirrorMapCompletion('Heart07', true);

    expect(sync.isSignedIn()).toBe(true);
    // the device's store mirrors either way; the account takes the delta
    expect(storage.readStore('la-heartpieces')).toEqual(new Set([7]));
    expect(storage.readQueue()).toEqual([
      { collection: 'la-heartpieces', item: '7', collected: true },
    ]);
    expect(posts[0]).toEqual([{ collection: 'la-heartpieces', item: '7', collected: true }]);
  });

  it('queues a false delta on un-completion (signed in)', async () => {
    const { bridge, sync, storage } = await freshBridge();
    installWindow();
    stubProgressFetch({});
    sync.startSync(() => {});

    bridge.mirrorMapCompletion('Heart07', false);

    expect(storage.readQueue()).toEqual([
      { collection: 'la-heartpieces', item: '7', collected: false },
    ]);
  });
});

describe('map clear mirror', () => {
  it('drops every mapped piece from both collections (guest)', async () => {
    const { bridge, storage } = await freshBridge();
    const target = installWindow();
    const mirrors = countMirrors(target, bridge.LA_MAP_SYNC_EVENT);
    storage.writeStore(findCollection('la-heartpieces')!, new Set([1, 5, 9]));
    storage.writeStore(findCollection('la-shells')!, new Set([50]));

    bridge.mirrorMapClear(['Heart01', 'Heart05', 'Shell50', 'Tail Cave']);

    expect(storage.readStore('la-heartpieces')).toEqual(new Set([9]));
    expect(storage.readStore('la-shells')).toEqual(new Set());
    expect(storage.readQueue()).toEqual([]);
    expect(mirrors.count()).toBe(1);
  });

  it('queues deletions for the mapped markers (signed in)', async () => {
    const { bridge, sync, storage } = await freshBridge();
    installWindow();
    const posts = stubProgressFetch({});
    sync.startSync(() => {});
    storage.writeStore(findCollection('la-heartpieces')!, new Set([1]));

    bridge.mirrorMapClear(['Heart01', 'Shell50', 'Warp01']);

    expect(storage.readQueue()).toEqual([
      { collection: 'la-heartpieces', item: '1', collected: false },
      { collection: 'la-shells', item: '50', collected: false },
    ]);
    expect(posts[0]).toEqual([
      { collection: 'la-heartpieces', item: '1', collected: false },
      { collection: 'la-shells', item: '50', collected: false },
    ]);
  });

  it('does nothing when no mapped marker was cleared', async () => {
    const { bridge, storage } = await freshBridge();
    const target = installWindow();
    const mirrors = countMirrors(target, bridge.LA_MAP_SYNC_EVENT);
    bridge.mirrorMapClear(['Tail Cave', 'Warp01']);
    expect(storage.readStore('la-heartpieces')).toEqual(new Set());
    expect(storage.readQueue()).toEqual([]);
    expect(mirrors.count()).toBe(0);
  });
});

describe('collection save -> map mirror', () => {
  it('leaves other collections alone', async () => {
    const { bridge, storage } = await freshBridge();
    installWindow();
    const other = COLLECTION_INDEX.find(
      (c) => c.id !== 'la-heartpieces' && c.id !== 'la-shells',
    )!;
    bridge.mirrorCollectionSave(other, new Set([1]), new Set());
    expect(localStorage.getItem('maps-la-completion')).toBeNull();
    expect(storage.readQueue()).toEqual([]);
  });

  it('writes added markers to the map guest store', async () => {
    const { bridge, mapStorage } = await freshBridge();
    installWindow();
    bridge.mirrorCollectionSave(
      findCollection('la-heartpieces')!,
      new Set([1, 2]),
      new Set(),
    );
    const store = mapStorage.LocalStorage.getStore('la', 'completion');
    expect(store.getItem('Heart01')).toBe(true);
    expect(store.getItem('Heart02')).toBe(true);
  });

  it('writes removed markers as false, matching the engine', async () => {
    const { bridge, mapStorage } = await freshBridge();
    installWindow();
    bridge.mirrorCollectionSave(
      findCollection('la-heartpieces')!,
      new Set(),
      new Set([1]),
    );
    const store = mapStorage.LocalStorage.getStore('la', 'completion');
    expect(store.getItem('Heart01')).toBe(false);
  });

  it('does nothing when nothing changed', async () => {
    const { bridge } = await freshBridge();
    installWindow();
    bridge.mirrorCollectionSave(
      findCollection('la-heartpieces')!,
      new Set([1]),
      new Set([1]),
    );
    expect(localStorage.getItem('maps-la-completion')).toBeNull();
  });

  it('ignores stale stored ids', async () => {
    const { bridge } = await freshBridge();
    installWindow();
    bridge.mirrorCollectionSave(findCollection('la-heartpieces')!, new Set([999]), new Set());
    expect(localStorage.getItem('maps-la-completion')).toBeNull();
  });

  it('queues la-map deltas and keeps the device store out (signed in)', async () => {
    const { bridge, sync, storage } = await freshBridge();
    installWindow();
    const posts = stubProgressFetch({});
    sync.startSync(() => {});

    bridge.mirrorCollectionSave(findCollection('la-heartpieces')!, new Set([7]), new Set());

    expect(storage.readQueue()).toEqual([
      { collection: 'la-map', item: 'Heart07', collected: true },
    ]);
    expect(posts[0]).toEqual([{ collection: 'la-map', item: 'Heart07', collected: true }]);
    // the map's reconciliation dialog only fires when the device store AND
    // the account both hold completions — writing the device store while
    // signed in would trip it on the map's next open.
    expect(localStorage.getItem('maps-la-completion')).toBeNull();
  });

  it('queues false deltas for removed pieces (signed in)', async () => {
    const { bridge, sync, storage } = await freshBridge();
    installWindow();
    stubProgressFetch({});
    sync.startSync(() => {});

    bridge.mirrorCollectionSave(findCollection('la-heartpieces')!, new Set(), new Set([3]));

    expect(storage.readQueue()).toEqual([
      { collection: 'la-map', item: 'Heart03', collected: false },
    ]);
  });
});

describe('LA_MAP_SYNC_EVENT', () => {
  it('is the event name App subscribes to', async () => {
    const { bridge } = await freshBridge();
    expect(bridge.LA_MAP_SYNC_EVENT).toBe('zelda-la-map-sync');
  });
});
